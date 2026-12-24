module Notifications
  # The email channel: ActionMailer over SMTP (Mailpit in development). The visible sender is the company.
  class EmailChannel < Channel
    def key = "email"
    def provider = "smtp"
    def address_for(contact) = contact.email.presence

    def deliver(delivery:, contact:, message:)
      branding = Tenancy::MessageBranding.for(Tenancy::Directory.company!(delivery.company_id))
      Mailer.message_email(to: address_for(contact), branding:, message:).deliver_now.message_id
    rescue Net::SMTPFatalError, Net::SMTPSyntaxError
      # A 5xx answer (unknown mailbox, refused sender) will not change by retrying.
      raise DeliveryFailed, "smtp_rejected"
    end
  end
end
