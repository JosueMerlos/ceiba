module Api
  module V1
    module Access
      # The anonymous side of an invitation: the link is the credential, until there is a session.
      class InvitationAcceptancesController < ::Api::BaseController
        include ::Api::UserTotpThrottle

        # PUBLIC on purpose: the invitee may have no account yet, and the token in the route is what authorizes. A session,
        # when the browser carries one, is resolved below and then its CSRF token is required. The second factor steps
        # need a session like any other route.
        skip_authentication! only: %i[show create]
        reject_support_mode!
        before_action :reject_support_mode_header!, only: %i[show create]
        # Ahead of the inherited CSRF check, which only asks for the token when it finds a session.
        prepend_before_action :resolve_optional_session, only: :create
        before_action { response.set_header("Cache-Control", "no-store") }
        skip_authorization! reason: "aceptar una invitación: la autoriza el token del enlace, no una membresía previa", only: %i[show create totp confirm_totp]

        throttle_user_totp only: :confirm_totp

        def show
          render json: { data: ::Access::Invitations::Details.call(params[:token]) }
        end

        def create
          result = ::Access::Invitations::Accept.call(
            token: params[:token], session: Current.session, account: typed_params(full_name: String, password: String, privacy_accepted: :boolean),
            client: { ip: request.remote_ip, user_agent: request.user_agent, previous_token: cookies[::Api::SessionCookie.name] }
          )
          ::Api::SessionCookie.write(cookies, result.session_token, expires_at: result.session.expires_at) if result.session_token
          render json: { data: { status: result.status, organization_id: result.organization_id, csrf_token: result.session.csrf_token } }
        end

        def totp
          render json: { data: ::Access::Invitations::SecondFactorEnrollment.start(token: params[:token], session: Current.session) }
        end

        def confirm_totp
          render json: { data: ::Access::Invitations::SecondFactorEnrollment.confirm(token: params[:token], session: Current.session, code: typed_params(totp_code: String)[:totp_code]) }
        end

        private

        # A support grant never accepts on someone's behalf.
        def reject_support_mode_header!
          raise Pundit::NotAuthorizedError, "No disponible en modo soporte" if request.headers.key?(::Api::SupportMode::HEADER)
        end

        def resolve_optional_session
          return if ::Api::BearerToken.present?(request)

          Current.session = ::Identity::CurrentSession.resolve(cookies[::Api::SessionCookie.name])
        end
      end
    end
  end
end
