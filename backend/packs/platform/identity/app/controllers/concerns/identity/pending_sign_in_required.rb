module Identity
  # For the second step's endpoints: the only thing that authenticates them is the pending sign-in's cookie, with its own
  # CSRF token. It gives no panel session, so nothing else accepts it.
  module PendingSignInRequired
    extend ActiveSupport::Concern

    included do
      include ::Api::UserTotpThrottle

      skip_authentication!
      reject_support_mode!
      before_action { response.set_header("Cache-Control", "no-store") }
      before_action :require_pending_sign_in!
    end

    private

    def require_pending_sign_in!
      raise ::Identity::Unauthenticated, "No hay un ingreso en curso" unless pending

      return if safe_method? || csrf_matches?(pending)

      raise ::Identity::InvalidCsrfToken, "Falta el token CSRF o no es válido"
    end

    def pending
      @pending ||= ::Identity::PendingSession.resolve(cookies[::Api::SessionCookie.name])
    end

    # Guesses are counted per account, not per address: a whole clinic may share one.
    def user_totp_subject = pending&.user_id || request.remote_ip

    def open_session_after
      result = pending.complete!(ip: request.remote_ip, user_agent: request.user_agent) { yield }
      ::Api::SessionCookie.write(cookies, result.token, expires_at: result.current_session.expires_at)
      render json: { data: ::Identity::AuthSessionSerializer.new(result.current_session).serializable_hash }
    end
  end
end
