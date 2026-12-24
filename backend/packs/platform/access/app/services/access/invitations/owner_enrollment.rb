module Access
  module Invitations
    # The second factor an owner turns on to take the organization. Both steps need the session of the invited address.
    module OwnerEnrollment
      # `enabled` accounts only confirm a code; others get the secret, the QR and the backup codes once.
      def self.start(token:, session:)
        with_owner_invitation(token, session) do |_invitation, _organization, user|
          next { enabled: true } if ::Identity::UserTwoFactor.enabled?(user.id)

          enrollment = ::Identity::UserTwoFactor.start(user_id: user.id, account: user.email)
          { enabled: false, qr_svg: enrollment.qr_svg, secret_key: enrollment.secret_key, backup_codes: enrollment.backup_codes }
        end
      end

      def self.confirm(token:, session:, code:)
        with_owner_invitation(token, session) do |invitation, organization, user|
          two_factor = ::Identity::UserTwoFactor
          accepted = two_factor.enabled?(user.id) ? two_factor.verify(user_id: user.id, code:) : two_factor.confirm(user_id: user.id, code:)
          raise ::Identity::TotpInvalid, "El código no es válido" unless accepted

          Completion.call(invitation:, organization:, user:)
          { status: "accepted", organization_id: organization.id }
        end
      end

      def self.with_owner_invitation(token, session)
        OpenInvitation.call(token, lock: true) do |invitation, organization|
          raise Errors::NotFound, "No se encontró la invitación" unless Ownership.invitation?(invitation)

          Ownership.ensure_vacant!(invitation)
          yield invitation, organization, Signee.call(invitation, session)
        end
      end
      private_class_method :with_owner_invitation
    end
  end
end
