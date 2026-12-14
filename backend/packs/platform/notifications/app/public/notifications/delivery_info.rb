module Notifications
  # What a send guard learns about a delivery: identifiers only, never the address or the message data.
  DeliveryInfo = Data.define(:id, :company_id, :customer_id, :template_key, :idempotency_key)
end
