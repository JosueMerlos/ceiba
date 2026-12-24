module Access
  module Invitations
    # How the invitee sees who invited them. A platform operator is never named.
    module InviterName
      PLATFORM = "El equipo de Ceiba".freeze

      def self.for(invitation)
        return PLATFORM if invitation.invited_by_type == "platform_staff"

        ::Identity::UserDirectory.summaries([ invitation.invited_by_id ])[invitation.invited_by_id]&.full_name || PLATFORM
      end
    end
  end
end
