module Access
  module Invitations
    module Revoke
      module_function

      def call(inviter:, invitation_id:)
        close!(LockedInvitation.call(inviter:, invitation_id:), inviter)
      end

      # For a caller that already holds the locks and checked the authority.
      def close!(invitation, inviter)
        invitation.update!(revoked_at: Time.current)
        Audit.record(action: "invitation.revoked", subject: invitation, after: invitation.audit_summary, actor: inviter)
        invitation
      end
    end
  end
end
