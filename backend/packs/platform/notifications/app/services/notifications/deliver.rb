module Notifications
  # Implementation of Notifications.deliver.
  class Deliver
    REQUESTED = "platform.notification_requested.v1".freeze

    def self.call(...) = new(...).call

    def initialize(template:, company:, customer:, data:, purpose:, idempotency_key:)
      @template = template.to_s
      @company = company
      @customer = customer
      @data = data.to_h.deep_stringify_keys
      @purpose = purpose.to_s
      @idempotency_key = idempotency_key.to_s
    end

    def call
      raise NotInTransaction unless ApplicationRecord.connection.transaction_open?

      @consent_required = Purposes.requires_consent?(@purpose)
      @contact = Recipients.active!(company: @company, customer: @customer)
      channels = Channels.all.select { |channel| Templates.available?(company: @company, key: @template, channel: channel.key) }
      raise UnknownTemplate, @template if channels.empty?

      channels.map { |channel| deliver_on(channel) }
    end

    private

    def deliver_on(channel)
      existing = find_existing(channel)
      return same_request!(existing).result if existing

      delivery = Delivery.new(company_id: @company.id, customer_id: @contact.id, template_key: @template, channel: channel.key, purpose: @purpose,
                              idempotency_key: @idempotency_key, status: status_for(channel))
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

    def same_request!(delivery)
      same = delivery.customer_id == @contact.id && delivery.template_key == @template && delivery.purpose == @purpose
      same ? delivery : raise(IdempotencyKeyReused)
    end
  end
end
