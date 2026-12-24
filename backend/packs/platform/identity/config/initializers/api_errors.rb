# Identity domain errors that the API translates to problem+json (see Api::ErrorRegistry).
#
# - InvalidCredentials and Unauthenticated are 401; InvalidCsrfToken and ForbiddenOrigin are 403. None exposes the
#   exception message, and InvalidCredentials is ONE code for "no such account" and "wrong password".
Rails.application.config.to_prepare do
  Api::ErrorRegistry.register(Identity::InvalidCredentials, status: :unauthorized, code: "auth.invalid_credentials")
  Api::ErrorRegistry.register(Identity::ResetLinkInvalid, status: :unprocessable_content, code: "auth.reset_link_invalid")
  Api::ErrorRegistry.register(Identity::AccountLocked, status: :too_many_requests, code: "auth.locked")
  Api::ErrorRegistry.register(Identity::Unauthenticated, status: :unauthorized, code: "auth.unauthenticated")
  Api::ErrorRegistry.register(Identity::InvalidCsrfToken, status: :forbidden, code: "auth.csrf_invalid")
  Api::ErrorRegistry.register(Identity::PasswordInvalid, status: :unprocessable_content, code: "auth.password_invalid")
  Api::ErrorRegistry.register(
    Identity::PasswordBreached, status: :unprocessable_content, code: "auth.password_breached",
    errors: ->(_error) { [ { field: "password", code: "breached", message: I18n.t("api.errors.auth.password_breached") } ] }
  )
  Api::ErrorRegistry.register(Identity::TotpInvalid, status: :unprocessable_content, code: "auth.totp_invalid")
  Api::ErrorRegistry.register(Identity::TotpNotEnrolled, status: :unprocessable_content, code: "auth.totp_not_enrolled")
  Api::ErrorRegistry.register(Identity::TotpAlreadyEnabled, status: :conflict, code: "auth.totp_already_enabled")
  Api::ErrorRegistry.register(Identity::ForbiddenOrigin, status: :forbidden, code: "auth.origin_forbidden")
end
