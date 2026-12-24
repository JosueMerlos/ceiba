module Access
  module Invitations
    # Invites an email to one role. Runs inside the organization's tenancy context.
    module Invite
      module_function

      def call(inviter:, email:, full_name:, role_key:, company_id: nil, branch_id: nil)
        Tenancy::LockOrganization.call(ActsAsTenant.current_tenant.id)
        destination = Destination.resolve(role_key, company_id:, branch_id:)
        inviter.ensure_may_give!(destination.role_key, company_id: destination.company_id, branch_id: destination.branch_id)
        address = InvitationEmail.normalize(email)
        ensure_not_member!(address, destination)
        retire_pending!(address, inviter)

        Issue.call(inviter:, email: address, full_name:, destination:)
      end

      def ensure_not_member!(email, destination)
        user_id = ::Identity::UserDirectory.id_by_email(email)
        return unless user_id && Membership.exists?(user_id:, role: destination.role, company_id: destination.company_id, branch_id: destination.branch_id)

        raise Errors::MembershipExists, "Esa persona ya tiene ese rol"
      end

      # An expired invitation is replaced only by someone who could have revoked it; otherwise the answer is the same as
      # for a live one, and says nothing about the role or place of the other.
      def retire_pending!(email, inviter)
        previous = Invitation.pending_or_expired.find_by(email:)
        return unless previous

        raise Errors::AlreadyPending, "Ya hay una invitación pendiente para ese correo" unless previous.status == "expired" && manageable_by?(previous, inviter)

        # NOWAIT: with the organization locked, waiting for a mail delivery would stall everything else there.
        previous.lock!("FOR UPDATE NOWAIT")
        Revoke.close!(previous, inviter)
      rescue ActiveRecord::LockWaitTimeout
        raise Errors::Busy, "La invitación se está enviando; intente de nuevo en unos segundos"
      end

      def manageable_by?(invitation, inviter) = inviter.may_give?(invitation.role_key, company_id: invitation.company_id, branch_id: invitation.branch_id)
      private_class_method :ensure_not_member!, :retire_pending!, :manageable_by?
    end
  end
end
