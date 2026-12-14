module Notifications
  # Meta's subscription check (GET) with a verify token that is not ours (403).
  class WebhookVerificationFailed < Error; end
end
