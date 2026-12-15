module Notifications
  # A webhook POST whose X-Hub-Signature-256 is missing or is not the HMAC of its body with the app secret (401).
  class WebhookSignatureInvalid < Error; end
end
