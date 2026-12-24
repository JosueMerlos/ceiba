module Access
  module Principal
    # A program calling with `Authorization: Bearer`. It lives inside ONE organization, holds only what its scopes grant
    # there, and never gets customers' personal data. It has no memberships.
    class ApiKey
      include Principal
      include MembershipChecks

      attr_reader :scopes

      def initialize(id:, organization_id:, scopes:)
        @id = id
        @organization_id = organization_id
        @scopes = scopes
      end

      def kind = :api_key
      def masks_pii? = true

      def activate!(target_organization_id)
        raise ArgumentError, "La clave de API es de otra organización" unless target_organization_id == organization_id

        ensure_current_tenant!(target_organization_id)
        rows = Access.permissions_for_api_scopes(scopes).map { |key| [ "organization", nil, nil, key, nil ] }
        use_grants(target_organization_id, Grants.new(rows))
      end

      def organization_ids = [ organization_id ]
    end
  end
end
