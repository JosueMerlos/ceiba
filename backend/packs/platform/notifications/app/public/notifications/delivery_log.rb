module Notifications
  # Read access to the delivery log for counting: only the company, the caller's idempotency key and when it went out. Never
  # the customer, the channel or the content. Must run inside a tenant context.
  module DeliveryLog
    COLUMNS = %i[company_id idempotency_key sent_at].freeze

    module_function

    def sent(template:) = recorded(template:).where(status: "sent")

    # Whatever happened to them afterwards.
    def recorded(template:) = Delivery.where(template_key: template).select(*COLUMNS).readonly
  end
end
