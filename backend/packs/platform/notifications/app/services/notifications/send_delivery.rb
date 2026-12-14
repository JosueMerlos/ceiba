module Notifications
  # Subscriber of platform.notification_requested.v1: sends one pending delivery. It runs inside the event's transaction,
  # so the provider call is the LAST step: only a failed COMMIT after it can repeat a message (at-least-once, the outbox
  # contract). Consent is checked again because it may have been revoked since the request.
  module SendDelivery
    module_function

    def call(event)
      delivery = Delivery.find_by(id: event.payload["delivery_id"])
      return unless delivery&.pending?

      delivery.lock!
      return unless delivery.pending?

      company = Tenancy::Directory.company!(delivery.company_id)
      contact = Customers::Contact.find(id: delivery.customer_id, company:)
      channel = Channels.fetch(delivery.channel)
      send_with(delivery, company, contact, channel)
    end

    def send_with(delivery, company, contact, channel)
      return finish(delivery, "skipped_no_consent") if Purposes.requires_consent?(delivery.purpose) && !consented?(delivery, company)
      return finish(delivery, "skipped_no_address") if contact.nil? || contact.archived || channel.address_for(contact).blank?
      return finish(delivery, "skipped_obsolete") unless SendGuards.allow?(info(delivery))

      message = channel.render(company:, key: delivery.template_key, data: data_for(delivery, contact))
      message_id = channel.deliver(delivery:, contact:, message:)
      channel.after_sent(delivery:, contact:, message_id:)
      finish(delivery, "sent", provider: channel.provider, provider_message_id: message_id, sent_at: Time.current)
    rescue TemplateDataMissing
      finish(delivery, "failed", error_code: "template_data_missing")
    rescue DeliveryFailed => error
      finish(delivery, "failed", provider: channel.provider, error_code: error.code)
    end

    def consented?(delivery, company)
      Consent.current(company:, customer: delivery.customer_id, purpose: delivery.purpose, channel: delivery.channel).present?
    end

    def info(delivery)
      DeliveryInfo.new(id: delivery.id, company_id: delivery.company_id, customer_id: delivery.customer_id, template_key: delivery.template_key,
                       idempotency_key: delivery.idempotency_key)
    end

    def data_for(delivery, contact) = delivery.data.merge("customer_first_name" => contact.full_name.split.first.to_s)

    def finish(delivery, status, **attributes) = delivery.update!(status:, payload: nil, **attributes)
    private_class_method :send_with, :consented?, :info, :data_for, :finish
  end
end
