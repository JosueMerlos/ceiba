module Notifications
  # System job, daily: drops message routes past their retention (a BAJA only reaches companies that wrote recently) and
  # inbound webhook events past theirs (their content is already cleared once processed). Both tables are global.
  class WhatsappPurgeJob
    include Sidekiq::Job

    sidekiq_options queue: "default", tenant: false

    def perform
      now = Time.current
      WhatsappMessageRoute.where(sent_at: ...(now - WhatsappMessageRoute::RETENTION)).in_batches(of: 1_000).delete_all
      WhatsappInboundEvent.where(received_at: ...(now - WhatsappInboundEvent::RETENTION)).in_batches(of: 1_000).delete_all
    end
  end
end
