module Access
  # The ONLY path that reads memberships across ALL organizations: "which organizations does this user belong to?"
  # (context selector; GET /organizations) and "who owns these organizations?" (the operator's listing). Row level security
  # forbids it, so each read goes through a function that returns only ids and what the listing shows. It is an explicit
  # privileged path, listed in AllowedFiles of the Ceiba/TenantBypass cop (CODEOWNERS review). It only READS, and the
  # caller passes ids it has already authorized.
  module MembershipDirectory
    module_function

    def organization_ids_for(user_id)
      values("SELECT * FROM cross_tenant_user_organization_ids(?)", user_id)
    end

    # Whether any membership of the user, in any organization, holds one of the roles.
    def holds_role?(user_id, role_keys)
      values("SELECT cross_tenant_user_holds_role(?, ARRAY[?]::text[])", user_id, role_keys.to_a).first
    end

    # [organization_id, user_id] of the owners of the given organizations, the longest-standing first.
    def owners_of(organization_ids)
      ApplicationRecord.connection.select_rows(ApplicationRecord.sanitize_sql(
        [ "SELECT organization_id, user_id FROM cross_tenant_organization_owners(ARRAY[?]::uuid[]) ORDER BY created_at", organization_ids ]
      ))
    end

    def organization_ids_owned_by(user_ids)
      values("SELECT * FROM cross_tenant_organization_ids_owned_by(ARRAY[?]::uuid[])", user_ids)
    end

    # The unaccepted (possibly expired) owner invitations of the given organizations, for the operator's listing.
    def owner_invitations_of(organization_ids)
      source = Invitation.sanitize_sql([ "cross_tenant_owner_invitations(ARRAY[?]::uuid[]) AS invitations", organization_ids ])
      ActsAsTenant.without_tenant { Invitation.from(source).pending_or_expired.includes(:role).readonly.to_a }
    end

    def organization_ids_awaiting_their_owner
      values("SELECT * FROM cross_tenant_organization_ids_awaiting_owner()")
    end

    def values(sql, *binds) = ApplicationRecord.connection.select_values(ApplicationRecord.sanitize_sql([ sql, *binds ]))
    private_class_method :values
  end
end
