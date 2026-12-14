module Notifications
  # Scheduled tasks of the pack (sidekiq-cron), loaded when the Sidekiq process boots.
  module Schedule
    JOBS = {
      "notifications_whatsapp_purge" => { "class" => "Notifications::WhatsappPurgeJob", "cron" => "20 3 * * *", "description" => "Purga rutas y eventos de WhatsApp vencidos" }
    }.freeze

    module_function

    def jobs = JOBS

    def load! = Sidekiq::Cron::Job.load_from_hash(JOBS.deep_dup)
  end
end
