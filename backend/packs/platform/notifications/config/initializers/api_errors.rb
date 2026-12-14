Rails.application.config.to_prepare do
  Api::ErrorRegistry.register(Notifications::WebhookSignatureInvalid, status: :unauthorized, code: "notifications.webhook_signature_invalid")
  Api::ErrorRegistry.register(Notifications::WebhookVerificationFailed, status: :forbidden, code: "notifications.webhook_verification_failed")
end
