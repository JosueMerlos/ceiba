module Identity
  # Email and password sign-in.
  #
  #   result = Identity::Authenticate.call(email:, password:, ip:, user_agent:, previous_token: cookie)
  #   result.token            # plain-text token: goes in the cookie and is stored nowhere else
  #   result.current_session  # Identity::CurrentSession
  #
  # - Raises Identity::InvalidCredentials for an unknown email or a wrong password (same class, same message).
  # - Constant time: `authenticate_by` computes bcrypt even when the account does not exist, so the response time does
  #   not reveal whether the email has an account.
  # - Rotation: login ALWAYS issues a new token and revokes the session the browser carried (even another user's), so a
  #   token fixed before login is useless afterwards (session fixation).
  class Authenticate
    Result = Data.define(:token, :current_session)

    def self.call(...) = new(...).call

    def initialize(email:, password:, ip: nil, user_agent: nil, previous_token: nil, now: Time.current)
      @email = email.to_s
      @password = password.to_s
      @ip = ip
      @user_agent = user_agent
      @previous_token = previous_token
      @now = now
    end

    def call
      # The password is always checked first, so a locked address costs the same work whether it has an account or not.
      user = User.authenticate_by(email: @email, password: @password)
      lockout = Lockout.new(@email, now: @now)
      reject_locked!(lockout) if lockout.remaining
      unless user
        lockout.record_failure
        reject_credentials!
      end
      lockout.clear

      User.transaction do
        verified_digest = user.password_digest
        # The password may have been changed while bcrypt was running: a session must never outlive that change.
        reject_credentials! unless user.lock!.password_digest == verified_digest

        open(user)
      end
    end

    private

    def reject_locked!(lockout)
      Audit.record_auth(action: "auth.locked", ip: @ip, user_agent: @user_agent, metadata: { "email_digest" => lockout.digest })
      raise AccountLocked, lockout.remaining
    end

    def open(user)
      attributes = { user:, ip: @ip, user_agent: @user_agent, previous_token: @previous_token, now: @now }
      second_factor_due?(user) ? StartSecondStep.call(**attributes) : OpenSession.call(**attributes)
    end

    def second_factor_due?(user)
      return false unless Rails.configuration.x.auth.second_factor_at_login

      UserTwoFactor.enabled?(user.id) || SecondFactorRequirement.required?(user.id)
    end

    # Audits the attempt and rejects it. The account is ALWAYS looked up (whether it exists or not) so both failures do
    # the same work. An HMAC pseudonym of the email is stored (Audit.pseudonymize; never the email or password): it
    # correlates attempts without retaining the email or a secret typed by mistake in that field. Written outside any
    # transaction, so it survives the 401.
    def reject_credentials!
      normalized = User.normalize_value_for(:email, @email)
      Audit.record_auth(
        action: "auth.login_failed", user_id: User.where(email: normalized).pick(:id), ip: @ip, user_agent: @user_agent,
        metadata: { email_digest: Audit.pseudonymize(normalized) }
      )
      raise InvalidCredentials, "Credenciales inválidas"
    end
  end
end
