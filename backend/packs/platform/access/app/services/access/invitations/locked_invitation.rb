module Access
  module Invitations
    # An invitation an inviter may manage, locked for a change. Organization first, then authority, then the row, which
    # is taken NOWAIT: the mail delivery holds it while it talks to the mail server, and waiting for it with the
    # organization locked would stall everything else there.
    module LockedInvitation
      module_function

      def call(inviter:, invitation_id:)
        Tenancy::LockOrganization.call(ActsAsTenant.current_tenant.id)
        invitation = Invitation.find(invitation_id)
        inviter.ensure_may_give!(invitation.role_key, company_id: invitation.company_id, branch_id: invitation.branch_id)
        invitation.lock!("FOR UPDATE NOWAIT")
        raise Errors::NotPending, "La invitación ya fue aceptada o revocada" if invitation.accepted_at || invitation.revoked_at

        invitation
      rescue ActiveRecord::LockWaitTimeout
        raise Errors::Busy, "La invitación se está enviando; intente de nuevo en unos segundos"
      end
    end
  end
end
