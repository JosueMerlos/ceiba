module Access
  module Principal
    # A platform operator looking at ONE organization with a support grant: every registered read permission, nothing
    # else, and customers' personal data masked. It has no memberships.
    class StaffSupport
      include Principal
      include SingleOrganization

      attr_reader :grant_id

      def initialize(id:, email:, full_name:, organization_id:, grant_id:)
        @id = id
        @email = email
        @full_name = full_name
        @organization_id = organization_id
        @grant_id = grant_id
      end

      def kind = :staff_support
      def actor_type = "platform_staff"

      private

      def granted_keys = Access.permission_keys.select { it.split(".").last == "read" }
    end
  end
end
