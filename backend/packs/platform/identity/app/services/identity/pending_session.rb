module Identity
  # The pending sign-in a request presents, as the rest of the app may see it.
  class PendingSession
    CSRF_KEY_PURPOSE = "ceiba/identity/pending-csrf".freeze

    def self.resolve(token, now: Time.current)
      pending = PendingSignIn.find_active_by_token(token, now:)
      pending && new(pending)
    end

    def initialize(pending)
      @pending = pending
    end

    def user_id = @pending.user_id
    def email = @pending.user.email
    def expires_at = @pending.expires_at

    # "verify" asks for a code of the app; "enroll" has to turn it on first.
    def step = UserTwoFactor.enabled?(user_id) ? "verify" : "enroll"

    def csrf_token
      key = Rails.application.key_generator.generate_key(CSRF_KEY_PURPOSE, 32)
      OpenSSL::HMAC.hexdigest("SHA256", key, @pending.id)
    end

    def valid_csrf_token?(candidate)
      candidate.is_a?(String) && ActiveSupport::SecurityUtils.secure_compare(candidate, csrf_token)
    end

    def abandon! = @pending.consume!

    # Spends the pending sign-in and opens the session, only if the block accepts the code. The user's row is locked and
    # the pending one consumed conditionally, so two requests cannot both get in; a wrong code rolls the consumption back.
    def complete!(ip:, user_agent:)
      user = @pending.user
      Session.transaction do
        user.lock!
        raise Unauthenticated, "El ingreso venció" unless @pending.consume!
        raise TotpInvalid, "El código no es válido" unless yield

        OpenSession.call(user:, ip:, user_agent:, previous_token: nil)
      end
    rescue TotpInvalid
      # Outside the transaction, so it is not rolled back with the attempt.
      Audit.record_auth(action: "auth.second_factor_failed", user_id:, ip:, user_agent:)
      raise
    end
  end
end
