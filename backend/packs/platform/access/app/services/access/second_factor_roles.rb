module Access
  # The roles that cannot sign in without a second factor.
  module SecondFactorRoles
    KEYS = %w[org_owner org_admin].freeze

    def self.include?(role_key) = KEYS.include?(role_key)
  end
end
