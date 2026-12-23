module Backoffice
  # A TOTP or a backup code against an ENABLED second factor. Before enrollment is confirmed both the secret and the codes
  # already exist, and accepting them here would skip the activation.
  class VerifyMfa
    def self.call(pending:, totp_code:, backup_code:, ip:, user_agent:)
      CompleteSignIn.call(pending:, ip:, user_agent:) do |staff|
        next unless staff.totp_enabled?
        next unless totp_code ? consume_totp(staff, totp_code) : consume_backup_code(staff, backup_code)

        { action: "staff.mfa_verified", metadata: { method: totp_code ? "totp" : "backup_code" } }
      end
    end

    def self.consume_totp(staff, code)
      step = Identity::Totp.new(secret: staff.totp_secret).verify(code, after_step: staff.totp_last_step)
      step && staff.update_columns(totp_last_step: step, updated_at: Time.current)
    end

    def self.consume_backup_code(staff, code)
      unused = BackupCode.where(staff_id: staff.id, code_digest: Identity::BackupCodes.digest(code), used_at: nil)
      unused.update_all(used_at: Time.current, updated_at: Time.current) == 1
    end
    private_class_method :consume_totp, :consume_backup_code
  end
end
