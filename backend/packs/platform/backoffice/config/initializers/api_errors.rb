# Back-office domain errors that the API translates to problem+json (see Api::ErrorRegistry).
Rails.application.config.to_prepare do
  Api::ErrorRegistry.register(Backoffice::MfaCodeInvalid, status: :unprocessable_content, code: "platform.mfa_code_invalid")
  Api::ErrorRegistry.register(Backoffice::MfaAlreadyEnabled, status: :conflict, code: "platform.mfa_already_enabled")
end
