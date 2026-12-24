module Api
  module Platform
    module Backoffice
      # Turns a finished sign-in into the response: the cookie and the session body.
      module SessionResponse
        private

        def render_signed_in(result)
          ::Backoffice::CurrentSession.cookie.write(cookies, result.token, expires_at: result.current_session.expires_at)
          render_session(result.current_session)
        end

        def render_session(current_session)
          render json: { data: ::Backoffice::PlatformSessionSerializer.new(current_session).serializable_hash }
        end
      end
    end
  end
end
