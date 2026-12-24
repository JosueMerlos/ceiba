module Identity
  # The panel user's second factor (TOTP with single-use backup codes).
  #
  #   enrollment = Identity::UserTwoFactor.start(user_id:, account: email)   # secret, QR and codes, shown ONCE
  #   Identity::UserTwoFactor.confirm(user_id:, code:)                      # => true and enabled
  #   Identity::UserTwoFactor.verify(user_id:, code:)                       # => true, and the code is spent
  module UserTwoFactor
    Enrollment = Data.define(:qr_svg, :secret_key, :backup_codes)
    # The platform staff's codes are issued as "Ceiba Plataforma"; an authenticator must be able to tell both apart.
    ISSUER = "Ceiba"

    module_function

    def enabled?(user_id) = enabled_ids([ user_id ]).any?

    # One query for a whole list of people.
    def enabled_ids(user_ids)
      UserTotpCredential.where(user_id: user_ids).where.not(enabled_at: nil).pluck(:user_id).to_set
    end

    # A new secret and new backup codes, replacing any earlier unconfirmed ones.
    def start(user_id:, account:)
      UserTotpCredential.transaction do
        credential = UserTotpCredential.lock.find_by(user_id:) || UserTotpCredential.new(user_id:)
        raise TotpAlreadyEnabled, "El 2FA ya está activo" if credential.enabled_at

        secret = Totp.generate_secret
        credential.update!(secret:)
        codes = replace_backup_codes(user_id)
        qr_svg = Totp.new(secret:, issuer: ISSUER).qr_svg(account:)
        Enrollment.new(qr_svg:, secret_key: secret, backup_codes: codes.map { BackupCodes.format(it) })
      end
    end

    # Enables a started enrollment with a code from the app. False when there is none, it is already enabled or the code
    # is wrong.
    def confirm(user_id:, code:)
      with_credential(user_id) do |credential|
        next false if credential.enabled_at || !consume(credential, code)

        credential.update!(enabled_at: Time.current)
        Audit.record_auth(action: "auth.totp_enabled", user_id:)
        true
      end
    end

    # A secret was generated and no code has confirmed it yet.
    def pending?(user_id) = UserTotpCredential.exists?(user_id:, enabled_at: nil)

    def password?(user_id:, password:) = !!User.find(user_id).authenticate(password.to_s)

    def verify(user_id:, code:)
      with_credential(user_id) { |credential| credential.enabled_at ? consume(credential, code) : false }
    end

    # A backup code, spent as it is accepted. Only for an enrollment that is on.
    def redeem_backup_code(user_id:, code:)
      return false unless enabled?(user_id)

      UserBackupCode.where(user_id:, code_digest: BackupCodes.digest(code), used_at: nil).update_all(used_at: Time.current) == 1
    end

    def with_credential(user_id)
      UserTotpCredential.transaction do
        credential = UserTotpCredential.lock.find_by(user_id:)
        credential ? yield(credential) : false
      end
    end

    # The row is locked by the caller, so two requests cannot spend the same step.
    def consume(credential, code)
      step = Totp.new(secret: credential.secret, issuer: ISSUER).verify(code, after_step: credential.last_step)
      step ? credential.update!(last_step: step) : false
    end

    def replace_backup_codes(user_id)
      UserBackupCode.where(user_id:).delete_all
      BackupCodes.generate.each { UserBackupCode.create!(user_id:, code_digest: BackupCodes.digest(it)) }
    end
    private_class_method :with_credential, :consume, :replace_backup_codes
  end
end
