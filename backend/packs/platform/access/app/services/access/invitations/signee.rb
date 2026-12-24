module Access
  module Invitations
    # The signed-in user, if the invitation was sent to their address.
    module Signee
      def self.call(invitation, session)
        user = session.principal
        return user if InvitationEmail.normalize(user.email) == invitation.email

        raise Errors::EmailMismatch, "La invitación es para otro correo"
      end
    end
  end
end
