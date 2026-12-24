module Access
  # Which roles a user may give, change or remove at a destination of the current organization: always roles BELOW their
  # own, so nobody invites a peer and nobody grants ownership (it only moves by transfer). The memberships are read on
  # each call, never from the request's principal: callers ask after locking the organization, and a user who has just
  # been demoted must not act on what they could do before.
  #
  # A destination is the organization (no ids), a company (`company_id`) or a branch (`company_id` and `branch_id`).
  module GrantableRoles
    BELOW = {
      "org_owner" => %w[org_admin company_manager branch_manager receptionist professional],
      "org_admin" => %w[company_manager branch_manager receptionist professional],
      "company_manager" => %w[branch_manager receptionist professional],
      "branch_manager" => %w[receptionist professional]
    }.freeze

    module_function

    def for_user(user_id, company_id: nil, branch_id: nil) = from(memberships_of(user_id), company_id:, branch_id:)

    def memberships_of(user_id) = Membership.where(user_id:).includes(:role).to_a

    # For a caller that asks about many places and already holds the memberships.
    def from(memberships, company_id: nil, branch_id: nil)
      level = branch_id ? "branch" : (company_id ? "company" : "organization")
      given = memberships
        .select { covers?(it, company_id:, branch_id:) }
        .flat_map { BELOW.fetch(it.role.key, []) }

      SYSTEM_ROLES.filter_map { |role_key, scope| role_key if scope == level && given.include?(role_key) }
    end

    def allowed?(user_id, role_key, company_id: nil, branch_id: nil) = for_user(user_id, company_id:, branch_id:).include?(role_key.to_s)

    def covers?(membership, company_id:, branch_id:)
      case membership.scope_level
      when "organization" then true
      when "company" then membership.company_id == company_id
      else !branch_id.nil? && membership.branch_id == branch_id
      end
    end
    private_class_method :covers?
  end
end
