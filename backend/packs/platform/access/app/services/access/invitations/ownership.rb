module Access
  module Invitations
    # What is particular to an invitation to own the organization.
    module Ownership
      ROLE = "org_owner".freeze

      module_function

      def invitation?(invitation) = invitation.role_key == ROLE

      def taken? = Membership.joins(:role).exists?(roles: { key: ROLE })

      # Checked before anything is created: the database would reject it only at the end.
      def ensure_vacant!(invitation)
        return unless invitation?(invitation) && taken?

        raise Errors::OwnerExists, "La organización ya tiene dueño"
      end
    end
  end
end
