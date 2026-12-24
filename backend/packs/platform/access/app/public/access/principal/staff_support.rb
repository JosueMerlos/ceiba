module Access
  module Principal
    # A platform operator looking at ONE organization with a support grant: every registered read permission, nothing
    # else, and customers' personal data masked. It has no memberships.
    class StaffSupport
      include Principal
      include MembershipChecks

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
      def masks_pii? = true

      def activate!(target_organization_id)
        raise ArgumentError, "El grant de soporte es de otra organización" unless target_organization_id == organization_id

        ensure_current_tenant!(target_organization_id)
        rows = Access.permission_keys.select { it.split(".").last == "read" }.map { |key| [ "organization", nil, nil, key, nil ] }
        use_grants(target_organization_id, Grants.new(rows))
      end

      def organization_ids = [ organization_id ]
    end
  end
end
