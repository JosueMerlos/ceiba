module Identity
  # Scheduled tasks of the pack (sidekiq-cron), loaded when the Sidekiq process boots. `load_from_hash` (without !) adds
  # or updates without deleting other packs' tasks.
  module Schedule
    JOBS = {
      "identity_purge_expired" => { "class" => "Identity::PurgeExpiredJob", "cron" => "47 3 * * *", "description" => "Purga registros de ingreso vencidos" }
    }.freeze

    module_function

    def jobs = JOBS

    def load! = Sidekiq::Cron::Job.load_from_hash(JOBS.deep_dup)
  end
end
