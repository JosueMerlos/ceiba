module Identity
  module PasswordResetDelivery
    # Per account: asking again gets the same answer, without flooding the person's inbox.
    MAILS_PER_HOUR = 3

    def self.call(user_id)
      user = User.find_by(id: user_id)
      return unless user
      return if PasswordReset.where(user_id:, created_at: 1.hour.ago..).count >= MAILS_PER_HOUR

      # A transient failure rolls the link back and the retry makes a new one.
      PasswordReset.transaction do
        reset = PasswordReset.issue!(user:)
        mail = PasswordResetMailer.reset(user:, link: "#{Tenancy::MessageBranding.base_url}/restablecer##{reset.token}")
        # At debug level ActionMailer logs the whole message, link included.
        ActionMailer::Base.logger.silence(Logger::INFO) { mail.deliver_now }
      end
    rescue Net::SMTPFatalError, Net::SMTPSyntaxError => error
      # A 5xx will not change by retrying. No address in the log.
      Rails.logger.warn({ msg: "password_reset.delivery_rejected", user_id:, error: error.class.name }.to_json)
    end
  end
end
