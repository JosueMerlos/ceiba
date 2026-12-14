module Appointments
  # Scheduled tasks of the module (sidekiq-cron), loaded when the Sidekiq process boots.
  module Schedule
    JOBS = {
      "appointments_reminder_scan" => { "class" => "Appointments::ReminderScanJob", "cron" => "*/5 * * * *", "description" => "Pide los recordatorios de citas que tocan" }
    }.freeze

    module_function

    def jobs = JOBS

    def load! = Sidekiq::Cron::Job.load_from_hash(JOBS.deep_dup)
  end
end
