module Api
  module Platform
    module Backoffice
      class SessionsController < ::Api::Platform::BaseController
        include SessionResponse

        # login has no session yet; logout is an auth/* endpoint, so a bad origin or token answers 403.
        platform_auth_endpoint!(only: :create, session: :none)
        platform_auth_endpoint!(only: :destroy, session: :full)

        def create
          typed_params(email: String, password: String) # a NUL byte would reach PostgreSQL and answer 500
          email, password = params.expect(:email, :password)
          result = ::Backoffice::Authenticate.call(
            email:, password:, ip: request.remote_ip, user_agent: request.user_agent,
            previous_token: cookies[::Backoffice::CurrentSession.cookie.name]
          )
          current = result.current_session
          ::Backoffice::CurrentSession.cookie.write(cookies, result.token, expires_at: current.expires_at)
          render json: { data: { step: result.step, csrf_token: current.csrf_token, expires_at: current.expires_at.iso8601 } }
        end

        def show = render_session(Current.session)

        def destroy
          Current.session.revoke!
          ::Backoffice::CurrentSession.cookie.clear(cookies)
          head :no_content
        end
      end
    end
  end
end
