module Notifications
  # Processes one stored WhatsApp webhook event (system job: the event is routed to its tenant inside).
  class WhatsappInboundJob
    include Sidekiq::Job

    sidekiq_options queue: "notifications", tenant: false

    def perform(event_id) = ProcessWhatsappInbound.call(event_id)
  end
end
