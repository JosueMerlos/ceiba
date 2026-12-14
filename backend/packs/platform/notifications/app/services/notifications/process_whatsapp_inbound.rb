module Notifications
  # Processes one stored WhatsApp webhook event once.
  module ProcessWhatsappInbound
    module_function

    def call(event_id)
      event = WhatsappInboundEvent.find_by(id: event_id)
      return if event.nil? || event.processed_at

      event.update!(processed_at: Time.current, payload: nil)
    end
  end
end
