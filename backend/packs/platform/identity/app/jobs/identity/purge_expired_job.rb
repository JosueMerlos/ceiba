module Identity
  # System job (no organization): deletes the sign-in records that expired more than a week ago.
  class PurgeExpiredJob
    include Sidekiq::Job

    sidekiq_options queue: "low", tenant: false

    def perform = Purge.expired
  end
end
