module Access
  module Principal
    # A program calling with `Authorization: Bearer`. It lives inside ONE organization, holds only what its scopes grant
    # there, and never gets customers' personal data. It has no memberships.
    class ApiKey
      include Principal
      include SingleOrganization

      attr_reader :scopes, :last_used_at

      def initialize(id:, organization_id:, scopes:, last_used_at: nil)
        @id = id
        @organization_id = organization_id
        @scopes = scopes
        @last_used_at = last_used_at
      end

      def kind = :api_key
      def masks_pii? = true

      private

      def granted_keys = Access.permissions_for_api_scopes(scopes)
    end
  end
end
