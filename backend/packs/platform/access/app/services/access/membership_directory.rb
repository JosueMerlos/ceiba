module Access
  # The ONLY path that reads memberships across ALL organizations: "which organizations does this user belong to?"
  # (context selector; GET /organizations) and "who owns these organizations?" (the operator's listing). It is an explicit
  # privileged path, listed in AllowedFiles of the Ceiba/TenantBypass cop (CODEOWNERS review). It only READS ids.
  #
  # Once RLS is enabled this read will need a per-user policy or a platform role with BYPASSRLS.
  module MembershipDirectory
    OWNER_ROLE = "org_owner".freeze

    module_function

    def organization_ids_for(user_id)
      ActsAsTenant.without_tenant { Membership.where(user_id:).distinct.pluck(:organization_id) }
    end

    # Whether any membership of the user, in any organization, holds one of the roles.
    def holds_role?(user_id, role_keys)
      ActsAsTenant.without_tenant { Membership.joins(:role).exists?(user_id:, roles: { key: role_keys }) }
    end

    # [organization_id, user_id] of the owners of the given organizations, the longest-standing first.
    def owners_of(organization_ids)
      ActsAsTenant.without_tenant { owner_memberships.where(organization_id: organization_ids).order(:created_at).pluck(:organization_id, :user_id) }
    end

    def organization_ids_owned_by(user_ids)
      ActsAsTenant.without_tenant { owner_memberships.where(user_id: user_ids).distinct.pluck(:organization_id) }
    end

    # The unaccepted (possibly expired) owner invitations of the given organizations, for the operator's listing.
    def owner_invitations_of(organization_ids)
      ActsAsTenant.without_tenant { owner_invitations.where(organization_id: organization_ids).includes(:role).to_a }
    end

    def organization_ids_awaiting_their_owner
      ActsAsTenant.without_tenant { owner_invitations.pluck(:organization_id) }
    end

    def owner_invitations = Invitation.pending_or_expired.joins(:role).where(roles: { key: OWNER_ROLE })

    def owner_memberships = Membership.joins(:role).where(roles: { key: OWNER_ROLE })
    private_class_method :owner_memberships, :owner_invitations
  end
end
