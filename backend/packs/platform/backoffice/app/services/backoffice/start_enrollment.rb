module Backoffice
  # A new secret and new backup codes, replacing any earlier unconfirmed ones. The codes are returned only here.
  class StartEnrollment
    Result = Data.define(:qr_svg, :secret_key, :backup_codes)

    def self.call(staff:)
      Staff.transaction do
        staff.lock!
        raise MfaAlreadyEnabled, "El 2FA ya está activo" if staff.totp_enabled?

        secret = Identity::Totp.generate_secret
        staff.update!(totp_secret: secret)
        codes = replace_backup_codes(staff)
        qr_svg = Identity::Totp.new(secret:).qr_svg(account: staff.email)
        Result.new(qr_svg:, secret_key: secret, backup_codes: codes.map { Identity::BackupCodes.format(it) })
      end
    end

    def self.replace_backup_codes(staff)
      BackupCode.where(staff_id: staff.id).delete_all
      Identity::BackupCodes.generate.each { BackupCode.create!(staff:, code_digest: Identity::BackupCodes.digest(it)) }
    end
    private_class_method :replace_backup_codes
  end
end
