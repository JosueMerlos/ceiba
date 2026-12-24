module Access
  module Invitations
    # A new link for seven more days; the previous one stops working at once. Whoever resends becomes the inviter, so a
    # resent invitation does not depend on the authority of someone who may be gone.
    module Resend
      module_function

      def call(inviter:, invitation_id:)
        invitation = LockedInvitation.call(inviter:, invitation_id:)
        invitation.update!(
          token_digest: Invitation.unknown_digest, expires_at: Invitation::LIFETIME.from_now,
          invited_by_type: inviter.actor_type, invited_by_id: inviter.id
        )
        Audit.record(action: "invitation.resent", subject: invitation, after: invitation.audit_summary, actor: inviter)
        Issue.request_mail(invitation)
        invitation
      end
    end
  end
end
