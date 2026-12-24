module Backoffice
  # Enables the second factor with a code from the app and completes the first sign-in.
  class ConfirmEnrollment
    def self.call(pending:, totp_code:, ip:, user_agent:)
      CompleteSignIn.call(pending:, ip:, user_agent:) do |staff|
        raise MfaAlreadyEnabled, "El 2FA ya está activo" if staff.totp_enabled?

        step = staff.totp_secret && Identity::Totp.new(secret: staff.totp_secret).verify(totp_code)
        next unless step

        # The step is recorded too: the confirmation code must not sign in again.
        staff.update_columns(totp_enabled_at: Time.current, totp_last_step: step, updated_at: Time.current)
        { action: "staff.mfa_enabled" }
      end
    end
  end
end
