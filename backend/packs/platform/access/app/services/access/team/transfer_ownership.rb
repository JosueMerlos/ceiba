module Access
  module Team
    # Moves the ownership to another member. The previous owner stays as administrator, so the organization never has
    # zero nor two owners, and whoever asks must still be the owner once the organization is locked.
    class TransferOwnership
      ADMIN_ROLE = "org_admin".freeze

      def self.call(...) = new(...).call

      def initialize(actor_id:, recipient_id:, organization_name:, totp_code:)
        @actor_id = actor_id
        @recipient_id = recipient_id
        @organization_name = organization_name
        @totp_code = totp_code
      end

      def call
        organization = ActsAsTenant.current_tenant
        Tenancy::LockOrganization.call(organization.id)
        owner = Membership.joins(:role).find_by(roles: { key: Invitations::Ownership::ROLE }, user_id: @actor_id)
        raise Pundit::NotAuthorizedError, "Solo el dueño puede transferir la propiedad" unless owner

        ensure_confirmed!(organization)
        recipient = recipient_memberships
        ensure_second_factor!
        move(owner, recipient)
        audit(organization)
        # A broken invariant must fail here, not at COMMIT, after the answer was built.
        ApplicationRecord.connection.execute("SET CONSTRAINTS enforce_single_org_owner IMMEDIATE")
      end

      private

      def ensure_confirmed!(organization)
        raise Errors::NameMismatch, "El nombre no coincide" unless normalize(@organization_name) == normalize(organization.name)
        raise ::Identity::TotpNotEnrolled, "Active el segundo factor para transferir" unless ::Identity::UserTwoFactor.enabled?(@actor_id)
      end

      def normalize(name) = name.to_s.unicode_normalize(:nfc).squish.downcase

      def recipient_memberships
        memberships = Membership.includes(:role).where(user_id: @recipient_id).to_a
        raise Errors::RecipientInvalid, "Elija a otra persona del equipo" if memberships.empty? || @recipient_id == @actor_id

        memberships
      end

      def ensure_second_factor!
        raise ::Identity::TotpInvalid, "El código no es válido" unless ::Identity::UserTwoFactor.verify(user_id: @actor_id, code: @totp_code)
      end

      # The previous owner leaves first: the other order would be two owners for a moment.
      def move(owner, recipient)
        step_down(owner)
        recipient.select { it.scope_level == "organization" }.each { RemoveMember.remove!(it) }
        GrantRole.call(user: ::Identity::Principal::User.new(id: @recipient_id, email: nil, full_name: nil), role_key: Invitations::Ownership::ROLE, organization: ActsAsTenant.current_tenant)
      end

      def step_down(owner)
        admin = Role.find_by!(key: ADMIN_ROLE)
        return RemoveMember.remove!(owner) if Membership.exists?(user_id: @actor_id, role: admin)

        before = LockedMembership.summary(owner)
        owner.update!(role: admin)
        Audit.record(action: "membership.changed", subject: owner, before:, after: LockedMembership.summary(owner))
      end

      def audit(organization)
        Audit.record(
          action: "ownership.transferred", subject: organization,
          before: { owner_user_id: @actor_id }, after: { owner_user_id: @recipient_id }
        )
      end
    end
  end
end
