module Access
  module Team
    # A membership an actor may change or remove, read after locking the organization: a transfer or a demotion that
    # happened meanwhile counts. The owner's never changes here; ownership only moves by transfer.
    module LockedMembership
      def self.call(actor_id:, membership_id:)
        Tenancy::LockOrganization.call(ActsAsTenant.current_tenant.id)
        membership = Membership.includes(:role).lock.find(membership_id)
        raise Errors::OwnerLocked, "La propiedad solo se mueve con una transferencia" if membership.role.key == Invitations::Ownership::ROLE

        Invitations::Inviter.user(actor_id).ensure_may_give!(membership.role.key, company_id: membership.company_id, branch_id: membership.branch_id)
        membership
      end

      def self.summary(membership)
        { user_id: membership.user_id, role: membership.role.key, scope_level: membership.scope_level,
          company_id: membership.company_id, branch_id: membership.branch_id }
      end
    end
  end
end
