module Identity
  # Sets a new password from a link. It closes everything the account had open and opens nothing: whoever set it signs in
  # like anyone else.
  class ResetPassword
    def self.call(...) = new(...).call

    # Whose link it is, without spending it.
    def self.account_of(token)
      link = PasswordReset.find_active_by_token(token)
      link ? link.user.email : raise(ResetLinkInvalid, "El enlace no sirve")
    end

    def initialize(token:, password:)
      @token = token
      @password = password
    end

    def call
      link = PasswordReset.find_active_by_token(@token) || invalid_link!
      user = link.user
      # On its own copy: a record with unsaved changes cannot be locked below.
      validate!(User.find(user.id))
      # Asks another service, so before any lock.
      BreachedPassword.ensure_safe!(@password)

      User.transaction { apply(user.lock!, link) }
      RateLimiting.exempt_login_email(user.email, period: Lockout::GRACE)
      nil
    end

    private

    def validate!(user)
      user.password = @password
      # An empty string is ignored by has_secure_password, which would keep the old one.
      user.errors.add(:password, :blank) if @password.blank?
      raise ActiveRecord::RecordInvalid, user if user.errors.any? || user.invalid?
    end

    # The user's row is locked first, the same order as a sign-in.
    def apply(user, link)
      invalid_link! unless link.consume!

      user.update!(password: @password)
      PasswordReset.consume_all_for(user)
      Session.revoke_all_for(user)
      PendingSignIn.consume_all_for(user)
      Lockout.new(user.email).grant_grace
      Audit.record_auth(action: "auth.password_reset", user_id: user.id)
    end

    def invalid_link! = raise(ResetLinkInvalid, "El enlace no sirve")
  end
end
