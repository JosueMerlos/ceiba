module Access
  module Invitations
    # The second factor turned on before taking a role that needs it. Both steps need the session of the invited address.
    module SecondFactorEnrollment
      APP_CODE = /\A\s*\d{3}\s?\d{3}\s*\z/

      # `enabled` accounts only confirm a code; others get the secret, the QR and the backup codes once.
      def self.start(token:, session:)
        with_invitation(token, session) do |_invitation, _organization, user|
          next { enabled: true } if ::Identity::UserTwoFactor.enabled?(user.id)

          enrollment = ::Identity::UserTwoFactor.start(user_id: user.id, account: user.email)
          { enabled: false, qr_svg: enrollment.qr_svg, secret_key: enrollment.secret_key, backup_codes: enrollment.backup_codes }
        end
      end

      def self.confirm(token:, session:, code:)
        with_invitation(token, session) do |invitation, organization, user|
          raise ::Identity::TotpInvalid, "El código no es válido" unless accepted?(user.id, code)

          Completion.call(invitation:, organization:, user:)
          { status: "accepted", organization_id: organization.id }
        end
      end

      # Whoever already has it on may have only a backup code at hand.
      def self.accepted?(user_id, code)
        two_factor = ::Identity::UserTwoFactor
        return two_factor.confirm(user_id:, code:) unless two_factor.enabled?(user_id)

        APP_CODE.match?(code.to_s) ? two_factor.verify(user_id:, code:) : two_factor.redeem_backup_code(user_id:, code:)
      end

      def self.with_invitation(token, session)
        OpenInvitation.call(token, lock: true) do |invitation, organization|
          raise Errors::NotFound, "No se encontró la invitación" unless SecondFactorRoles.include?(invitation.role_key)

          Ownership.ensure_vacant!(invitation)
          yield invitation, organization, Signee.call(invitation, session)
        end
      end
      private_class_method :with_invitation, :accepted?
    end
  end
end
