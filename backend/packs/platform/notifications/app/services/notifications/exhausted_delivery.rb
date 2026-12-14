module Notifications
  # `on_exhausted` of the send subscriber: a delivery Sidekiq gave up on ends `failed` (retries_exhausted) instead of
  # staying pending forever, and its encrypted data is cleared like any finished delivery.
  module ExhaustedDelivery
    module_function

    def call(event)
      delivery = Delivery.lock.find_by(id: event.payload["delivery_id"])
      delivery.update!(status: "failed", error_code: "retries_exhausted", payload: nil) if delivery&.pending?
    end
  end
end
