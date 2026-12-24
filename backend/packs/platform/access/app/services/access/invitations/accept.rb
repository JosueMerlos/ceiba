module Access
  module Invitations
    # Takes an invitation: creates the account (or uses the signed-in one, which must be of the same address) and gives
    # the role. An invitation to a role that needs a second factor stays pending until it is on (see SecondFactorEnrollment).
    #
    #   account: { full_name:, password:, privacy_accepted: }   # ignored with a session
    #   client:  { ip:, user_agent:, previous_token: }
    class Accept
      Result = Data.define(:status, :organization_id, :session, :session_token)

      def self.call(...) = new(...).call

      def initialize(token:, session:, account:, client:)
        @token = token
        @session = session
        @account = account
        @client = client
      end

      def call
        refuse_breached_password unless @session

        OpenInvitation.call(@token, lock: true) do |invitation, organization|
          Ownership.ensure_vacant!(invitation)
          user, opened = @session ? [ signed_in_user(invitation), nil ] : register(invitation)
          second_factor_first = SecondFactorRoles.include?(invitation.role_key)
          Completion.call(invitation:, organization:, user:) unless second_factor_first

          Result.new(
            status: second_factor_first ? "totp_required" : "accepted", organization_id: organization.id,
            session: opened&.current_session || @session, session_token: opened&.token
          )
        end
      end

      private

      # Before any lock, because it asks another service; and only for a link that works, so a made-up one asks nobody.
      def refuse_breached_password
        OpenInvitation.call(@token, lock: false) { nil }
        ::Identity::BreachedPassword.ensure_safe!(@account[:password].to_s)
      end

      def signed_in_user(invitation) = Signee.call(invitation, @session)

      def register(invitation)
        raise Errors::AccountExists, "Ese correo ya tiene cuenta: ingrese para aceptar" if ::Identity::UserDirectory.id_by_email(invitation.email)

        ensure_privacy_accepted!(invitation)
        opened = open_account(invitation)
        invitation.update!(privacy_notice_version: PrivacyNotice::VERSION, privacy_accepted_at: Time.current)
        [ opened.current_session.principal, opened ]
      end

      def open_account(invitation)
        ::Identity::RegisterUser.call(
          email: invitation.email, full_name: @account[:full_name], password: @account[:password], **@client
        )
      rescue ::Identity::EmailTaken
        raise Errors::AccountExists, "Ese correo ya tiene cuenta: ingrese para aceptar"
      end

      def ensure_privacy_accepted!(invitation)
        return if @account[:privacy_accepted] == true

        invitation.errors.add(:privacy_accepted, :accepted)
        raise ActiveRecord::RecordInvalid, invitation
      end
    end
  end
end
