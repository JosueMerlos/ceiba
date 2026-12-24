module Identity
  # Its only argument is the account's id (or nil): the link's secret is born while sending, never in the queue.
  class PasswordResetJob
    include Sidekiq::Job

    sidekiq_options queue: "notifications", tenant: false

    def perform(user_id)
      PasswordResetDelivery.call(user_id) if user_id
    end
  end
end
