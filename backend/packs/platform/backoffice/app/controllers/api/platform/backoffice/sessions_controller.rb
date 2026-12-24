module Api
  module Platform
    module Backoffice
      class SessionsController < ::Api::Platform::BaseController
        include SessionResponse

        # login has no session yet. The others are auth/* endpoints too: they are not hidden.
        platform_auth_endpoint!(only: :create, session: :none)
        platform_auth_endpoint!(only: %i[show destroy], session: :full)

        def create
          typed_params(email: String, password: String) # text PostgreSQL would reject answers 400, not 500
          email, password = params.expect(:email, :password)
          result = ::Backoffice::Authenticate.call(
            email:, password:, ip: request.remote_ip, user_agent: Current.user_agent,
            previous_token: cookies[::Backoffice::CurrentSession.cookie.name]
          )
          current = result.current_session
          ::Backoffice::CurrentSession.cookie.write(cookies, result.token, expires_at: current.expires_at)
          render json: { data: { step: result.step, csrf_token: current.csrf_token, expires_at: current.expires_at.iso8601 } }
        end

        def show = render_session(Current.session)

        def destroy
          ::Backoffice::SignOut.call(Current.session)
          ::Backoffice::CurrentSession.cookie.clear(cookies)
          head :no_content
        end

        private

        # An expired session cannot sign out, yet signing out is how the operator closes support access.
        def session_rejected(token)
          return unless action_name == "destroy"

          session = ::Backoffice::Session.find_unrevoked(token)
          ::Backoffice::SignOut.call(::Backoffice::CurrentSession.new(session)) if session
        end
      end
    end
  end
end
