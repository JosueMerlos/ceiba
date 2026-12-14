module Notifications
  # Implementation of Notifications.deliver.
  class Deliver
    REQUESTED = "platform.notification_requested.v1".freeze

    def self.call(...) = new(...).call

    def initialize(template:, company:, customer:, data:, purpose:, idempotency_key:, channels: nil)
      @template = template.to_s
      @company = company
      @customer = customer
      @data = data.to_h.deep_stringify_keys
      @purpose = purpose.to_s
      @idempotency_key = idempotency_key.to_s
      @only = channels&.map(&:to_s)
    end

    def call
      raise NotInTransaction unless ApplicationRecord.connection.transaction_open?

      kind = Templates.kind!(@template)
      @consent_required = Purposes.requires_consent?(@purpose)
      raise ArgumentError, "La plantilla #{@template} es de la finalidad #{kind.purpose}, no #{@purpose}" unless kind.purpose == @purpose

      @contact = Recipients.active!(company: @company, customer: @customer)
      # A repeated key answers with what the first call decided, whatever changed since (a consent, an address).
      existing = Delivery.where(company_id: @company.id, idempotency_key: @idempotency_key).to_a
      return ordered(existing, kind).map { same_request!(it).result } if existing.any?

      channels = channels_for(kind)
      raise UnknownTemplate, @template if channels.empty?

      kind.policy == :first_consented ? deliver_first(channels) : channels.map { deliver_on(it, status_for(it)) }
    end

    private

    def channels_for(kind)
      keys = kind.channels & Channels.registered.keys
      keys &= @only if @only
      keys.map { Channels.fetch(it) }.select { Templates.available?(company: @company, key: @template, channel: it.key) }
    end

    # The first channel that can carry it gets the message; the ones before it record why they could not, and the ones
    # after it get no row (they were never needed).
    def deliver_first(channels)
      channels.each_with_object([]) do |channel, results|
        status = status_for(channel)
        results << deliver_on(channel, status)
        break results if status == "pending"
      end
    end

    def deliver_on(channel, status)
      delivery = Delivery.new(company_id: @company.id, customer_id: @contact.id, template_key: @template, channel: channel.key, purpose: @purpose,
                              idempotency_key: @idempotency_key, status:)
      delivery.payload = @data.to_json if delivery.pending?
      ApplicationRecord.transaction(requires_new: true) do
        delivery.save!
        Events.publish(REQUESTED, delivery_id: delivery.id) if delivery.pending?
      end
      delivery.result
    rescue ActiveRecord::RecordNotUnique
      # A concurrent call with the same key won; the savepoint kept the caller's transaction usable.
      same_request!(find_existing(channel)).result
    end

    def status_for(channel)
      return "skipped_no_consent" if @consent_required && !consented?(channel)
      return "skipped_no_address" if channel.address_for(@contact).blank?

      "pending"
    end

    def consented?(channel)
      Consent.current(company: @company, customer: @contact.id, purpose: @purpose, channel: channel.key).present?
    end

    def find_existing(channel) = Delivery.find_by(company_id: @company.id, idempotency_key: @idempotency_key, channel: channel.key)

    def ordered(deliveries, kind) = deliveries.sort_by { kind.channels.index(it.channel) || kind.channels.size }

    def same_request!(delivery)
      same = delivery.customer_id == @contact.id && delivery.template_key == @template && delivery.purpose == @purpose
      same ? delivery : raise(IdempotencyKeyReused)
    end
  end
end
