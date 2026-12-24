module Access
  module Invitations
    # Sends the mail of an invitation. The secret is born here: only its digest is stored, and it travels nowhere but in
    # the message. A transient SMTP failure rolls everything back and the retry makes a new one.
    module Delivery
      module_function

      def call(event)
        invitation = Invitation.lock.find_by(id: event.payload["invitation_id"])
        return unless invitation && current_request?(invitation, event.payload["placeholder_digest"])

        secret = SecureRandom.urlsafe_base64(32)
        invitation.update_columns(token_digest: Invitation.digest(secret), updated_at: Time.current)
        deliver(invitation, "#{invitation.organization_id}.#{secret}")
      end

      def current_request?(invitation, placeholder_digest) = invitation.status == "pending" && invitation.token_digest == placeholder_digest

      def deliver(invitation, token)
        mail = InvitationMailer.invitation(invitation:, link: "#{Tenancy::MessageBranding.base_url}/invitacion/#{token}")
        # At debug level ActionMailer logs the whole message, link included.
        ActionMailer::Base.logger.silence(Logger::INFO) { mail.deliver_now }
      rescue Net::SMTPFatalError, Net::SMTPSyntaxError => error
        # A 5xx will not change by retrying: the invitation stays pending and can be resent. No address in the log.
        Rails.logger.warn({ msg: "invitation.delivery_rejected", invitation_id: invitation.id, error: error.class.name }.to_json)
      end
      private_class_method :current_request?, :deliver
    end
  end
end
