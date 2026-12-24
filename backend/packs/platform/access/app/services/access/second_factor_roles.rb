module Access
  # The roles that cannot sign in without a second factor.
  module SecondFactorRoles
    KEYS = %w[org_owner org_admin].freeze
  end
end
