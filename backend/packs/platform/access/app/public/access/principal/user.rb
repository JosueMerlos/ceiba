module Access
  module Principal
    # The person authenticated by a session, with the permissions their memberships give them IN THE ACTIVE ORGANIZATION.
    #
    # Request lifecycle: Access::RouteContext builds it from the identity (Identity::Principal::User), validates the route
    # and activates it (`activate!`) INSIDE Tenancy.with_context: that is the request's ONLY permissions query and it is
    # memoized. Afterwards `can?`, `reach`, `member?`... do not hit the database.
    #
    # It never queries on its own or crosses organizations: when inactive, or given a scope of another organization, it
    # denies (a user with memberships in X and Y only uses those of the route's organization).
    class User
      include Principal
      include MembershipChecks

      # `identity_user`: any object with id, email and full_name (Identity::Principal::User).
      def initialize(identity_user)
        @id = identity_user.id
        @email = identity_user.email
        @full_name = identity_user.full_name
      end

      def kind = :user

      # Loads (one query) the user's memberships and permissions in `organization_id`. Requires being inside
      # Tenancy.with_context of THAT organization, so the tenant bounds the query and another organization's can't be loaded.
      def activate!(organization_id)
        ensure_current_tenant!(organization_id)
        use_grants(organization_id, Grants.load(
          user_id: id, upward_keys: Access.registry.upward_keys,
          branch_company: ->(branch_id) { Tenancy::Directory.branch_company_id(branch_id) }
        ))
      end

      # Organizations where it has any membership (context selector). Crosses tenants ON PURPOSE: this is the only path and
      # it lives in Access::MembershipDirectory (cop Ceiba/TenantBypass, AllowedFiles). Memoized.
      def organization_ids = @organization_ids ||= MembershipDirectory.organization_ids_for(id)
    end
  end
end
