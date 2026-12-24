module Access
  module Invitations
    # Creates the row and asks for its mail, in the caller's transaction and tenant context. It checks no authority:
    # that is the caller's (Invite for panel users, the owner invitation for operators).
    module Issue
      module_function

      def call(inviter:, email:, full_name:, destination:)
        invitation = Invitation.create!(
          email:, full_name:, role: destination.role, company_id: destination.company_id, branch_id: destination.branch_id,
          invited_by_type: inviter.actor_type, invited_by_id: inviter.id, token_digest: Invitation.unknown_digest,
          expires_at: Invitation::LIFETIME.from_now
        )
        Audit.record(action: "membership.invited", subject: invitation, after: invitation.audit_summary, actor: inviter)
        request_mail(invitation)
        invitation
      end

      # The secret is only generated when the mail is sent, so it never crosses the outbox or a queue. The placeholder
      # digest tells the delivery whether this request is still the current one.
      def request_mail(invitation)
        Events.publish("platform.invitation_requested.v1", invitation_id: invitation.id, placeholder_digest: invitation.token_digest)
      end
    end
  end
end
