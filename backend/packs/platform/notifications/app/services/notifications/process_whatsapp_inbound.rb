module Notifications
  # Processes one stored WhatsApp webhook event, once, and clears its content. The event has no tenant: it is routed by
  # WhatsappMessageRoute and each effect runs inside the tenant of the message it concerns.
  #   - a status (delivered / read / failed) updates the delivery of the sent message;
  #   - a text that is exactly «BAJA» or «STOP» (any case, accents, spaces or punctuation) revokes the customer's WhatsApp
  #     consents: in the company of the quoted message, or else in every company that wrote to that number recently;
  #   - the «Confirmo mi asistencia» button publishes platform.notification_reply_received.v1 for the quoted delivery.
  # Every effect is idempotent, so a retried job repeats nothing.
  module ProcessWhatsappInbound
    OPT_OUT_WORDS = %w[BAJA STOP].freeze
    REPLY_EVENT = "platform.notification_reply_received.v1".freeze
    REPLIES = [ WhatsappTemplates::CONFIRM_ATTENDANCE ].freeze

    module_function

    def call(event_id)
      event = WhatsappInboundEvent.find_by(id: event_id)
      return if event.nil? || event.processed_at

      payload = event.payload.to_h
      event.kind == "status" ? status(payload) : message(payload, event.event_key)
      event.update!(processed_at: Time.current, payload: nil)
    end

    def status(payload)
      route = WhatsappMessageRoute.find_by(provider_message_id: payload["id"])
      return unless route

      within(route) do
        delivery = Delivery.find_by(id: route.delivery_id, company_id: route.company_id)&.lock!
        delivery&.update!(receipt(delivery, payload))
      end
    end

    # Order-independent: a time is only filled in once, and a read message was necessarily delivered.
    def receipt(delivery, payload)
      at = timestamp(payload)
      case payload["status"]
      when "delivered" then { delivered_at: delivery.delivered_at || at }
      when "read" then { delivered_at: delivery.delivered_at || at, read_at: delivery.read_at || at }
      when "failed" then delivery.status == "sent" ? { status: "failed", error_code: "whatsapp_#{Array(payload['errors']).first.to_h['code']}" } : {}
      else {}
      end
    end

    def message(payload, key)
      case payload["type"]
      when "text" then opt_out(payload, key) if opt_out?(payload.dig("text", "body"))
      when "button" then reply(payload) if REPLIES.include?(payload.dig("button", "payload"))
      end
    end

    def opt_out?(text) = OPT_OUT_WORDS.include?(I18n.transliterate(text.to_s).upcase.gsub(/[^A-Z]/, ""))

    def opt_out(payload, key)
      opt_out_routes(payload).group_by(&:organization_id).each_value do |routes|
        within(routes.first) do
          Delivery.where(id: routes.map(&:delivery_id)).distinct.pluck(:company_id, :customer_id).each do |company_id, customer_id|
            revoke(Tenancy::Directory.company!(company_id), customer_id, key)
          end
        end
      end
    end

    # The quoted message's route if known; otherwise every company that wrote to that number within the route retention.
    def opt_out_routes(payload)
      quoted = WhatsappMessageRoute.find_by(provider_message_id: payload.dig("context", "id")) if payload.dig("context", "id")
      return [ quoted ] if quoted

      digest = RecipientDigest.call(payload["from"])
      digest ? WhatsappMessageRoute.recent_for(digest).to_a : []
    end

    def revoke(company, customer_id, message_id)
      Purposes.with_consent.each do |purpose|
        Consent.revoke(company:, customer: customer_id, purpose:, channel: "whatsapp", source: "whatsapp_reply", evidence: { message_id: })
      end
    rescue UnknownCustomer
      # Deleted since the message was sent: nothing left to revoke.
      nil
    end

    def reply(payload)
      route = WhatsappMessageRoute.find_by(provider_message_id: payload.dig("context", "id"))
      return unless route

      within(route) do
        delivery = Delivery.find_by(id: route.delivery_id, company_id: route.company_id)
        next unless delivery

        Events.publish(REPLY_EVENT, delivery_id: delivery.id, company_id: delivery.company_id, customer_id: delivery.customer_id,
                                    template_key: delivery.template_key, idempotency_key: delivery.idempotency_key, reply: payload.dig("button", "payload"))
      end
    end

    def within(route, &)
      organization = Tenancy::Directory.organizations_for([ route.organization_id ]).first
      Tenancy.with_context(organization:, &) if organization
    end

    def timestamp(payload) = Time.zone.at(Integer(payload["timestamp"], exception: false) || Time.current.to_i)
    private_class_method :status, :receipt, :message, :opt_out?, :opt_out, :opt_out_routes, :revoke, :reply, :within, :timestamp
  end
end
