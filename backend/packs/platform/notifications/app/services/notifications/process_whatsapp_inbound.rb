module Notifications
  # Processes one stored WhatsApp webhook event, once, and clears its content. The event has no tenant: it is routed by
  # WhatsappMessageRoute and each effect runs inside the tenant of the message it concerns.
  #   - a status (delivered / read / failed) updates the delivery of the sent message;
  #   - a text that is exactly «BAJA» or «STOP» (any case, accents, spaces or punctuation) revokes the customer's WhatsApp
  #     consents: in the company of the quoted message, or else in every company that wrote to that number recently;
  #   - the «Confirmo mi asistencia» button publishes platform.notification_reply_received.v1 for the quoted delivery.
  # Every effect is idempotent, so a retried job repeats nothing.
  module ProcessWhatsappInbound
    # Meta can report on a message before the transaction that sent it commits its route: a young event without a route
    # is retried; past this margin the message is simply not ours.
    ROUTE_GRACE = 10.minutes
    class RouteNotYetKnown < StandardError; end

    # "sent" changes nothing (the delivery is already sent): it must not wait for the route.
    RECEIPTS = %w[delivered read failed].freeze
    OPT_OUT_WORDS = %w[BAJA STOP].freeze
    REPLY_EVENT = "platform.notification_reply_received.v1".freeze
    REPLIES = [ WhatsappTemplates::CONFIRM_ATTENDANCE ].freeze

    module_function

    def call(event_id)
      event = WhatsappInboundEvent.find_by(id: event_id)
      return if event.nil? || event.processed_at

      payload = event.payload.to_h
      event.kind == "status" ? status(payload, event) : message(payload, event)
      event.update!(processed_at: Time.current, payload: nil)
    end

    def status(payload, event)
      return unless RECEIPTS.include?(payload["status"])

      route = route_for(payload["id"], event)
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

    def message(payload, event)
      case payload["type"]
      when "text" then opt_out(payload, event.event_key) if opt_out?(payload.dig("text", "body"))
      when "button" then reply(payload, event) if REPLIES.include?(payload.dig("button", "payload"))
      end
    end

    def route_for(message_id, event)
      route = WhatsappMessageRoute.find_by(provider_message_id: message_id) if message_id
      raise RouteNotYetKnown if route.nil? && message_id && event.received_at > ROUTE_GRACE.ago

      route
    end

    def opt_out?(text) = OPT_OUT_WORDS.include?(I18n.transliterate(text.to_s).upcase.gsub(/[^A-Z]/, ""))

    # Only a customer who still has the sender's number: a number given to someone else does not opt out its old owner.
    def opt_out(payload, key)
      sender = RecipientDigest.call(payload["from"])
      return unless sender

      opt_out_routes(payload, sender).group_by(&:organization_id).each_value do |routes|
        within(routes.first) do
          Delivery.where(id: routes.map(&:delivery_id)).distinct.pluck(:company_id, :customer_id).each do |company_id, customer_id|
            company = Tenancy::Directory.company!(company_id)
            contact = Customers::Contact.find(id: customer_id, company:)
            revoke(company, customer_id, key) if contact && RecipientDigest.call(contact.phone_e164) == sender
          end
        end
      end
    end

    # The quoted message's route if known; otherwise every company that wrote to that number within the route retention.
    def opt_out_routes(payload, sender)
      quoted = WhatsappMessageRoute.find_by(provider_message_id: payload.dig("context", "id")) if payload.dig("context", "id")
      quoted ? [ quoted ] : WhatsappMessageRoute.recent_for(sender).to_a
    end

    def revoke(company, customer_id, message_id)
      Purposes.with_consent.each do |purpose|
        Consent.revoke(company:, customer: customer_id, purpose:, channel: "whatsapp", source: "whatsapp_reply", evidence: { message_id: })
      end
    rescue UnknownCustomer
      # Deleted since the message was sent: nothing left to revoke.
      nil
    end

    def reply(payload, event)
      route = route_for(payload.dig("context", "id"), event)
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
    private_class_method :status, :receipt, :message, :route_for, :opt_out?, :opt_out, :opt_out_routes, :revoke, :reply, :within, :timestamp
  end
end
