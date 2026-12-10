module Notifications
  # The key already names a delivery for another customer, template or purpose: returning that delivery would silently
  # skip this message, so the caller's key scheme is wrong.
  class IdempotencyKeyReused < Error
    def initialize(msg = "La idempotency_key ya se usó para otra entrega") = super
  end
end
