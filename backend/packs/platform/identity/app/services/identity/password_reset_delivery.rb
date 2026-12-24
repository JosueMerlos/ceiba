module Identity
  module PasswordResetDelivery
    # Per account: asking again gets the same answer, without flooding the person's inbox.
    MAILS_PER_HOUR = 3

    def self.call(user_id)
      user = User.find_by(id: user_id)
      reset = user && issue(user)
      return unless reset

      deliver(user, reset)
    rescue Net::SMTPFatalError, Net::SMTPSyntaxError => error
      # A 5xx will not change by retrying. No address in the log.
      Rails.logger.warn({ msg: "password_reset.delivery_rejected", user_id:, error: error.class.name }.to_json)
    end

    # Counted and issued under the account's lock, so two jobs cannot both take the last mail of the hour.
    def self.issue(user)
      PasswordReset.transaction do
        user.lock!
        PasswordReset.issue!(user:) if PasswordReset.where(user_id: user.id, created_at: 1.hour.ago..).count < MAILS_PER_HOUR
      end
    end

    # Sent outside any transaction. A link that never left is removed: it does not count, and the retry makes a new one.
    def self.deliver(user, reset)
      mail = PasswordResetMailer.reset(user:, link: "#{Tenancy::MessageBranding.base_url}/restablecer##{reset.token}")
      # At debug level ActionMailer logs the whole message, link included.
      ActionMailer::Base.logger.silence(Logger::INFO) { mail.deliver_now }
    rescue StandardError
      reset.destroy!
      raise
    end
    private_class_method :issue, :deliver
  end
end
