module Notifications
  # Stores each message and status of a signed WhatsApp webhook body as one WhatsappInboundEvent and enqueues its
  # processing. The event key is the message id, or "<message id>:<status>" for a status (Meta repeats the id of the sent
  # message across sent/delivered/read/failed): a redelivered event hits the unique key and is neither stored nor enqueued again.
  module WhatsappInbound
    module_function

    def store(body)
      changes(body).each do |value|
        Array(value["messages"]).each { record("message", it["id"], it) }
        Array(value["statuses"]).each { record("status", "#{it['id']}:#{it['status']}", it) }
      end
    end

    def changes(body)
      return [] unless body.is_a?(Hash)

      Array(body["entry"]).flat_map { Array(it.is_a?(Hash) ? it["changes"] : nil) }.filter_map { it["value"] if it.is_a?(Hash) && it["value"].is_a?(Hash) }
    end

    def record(kind, key, payload)
      return unless payload.is_a?(Hash) && payload["id"].present?

      event = WhatsappInboundEvent.transaction(requires_new: true) do
        WhatsappInboundEvent.create!(event_key: key, kind:, payload:, received_at: Time.current)
      end
      WhatsappInboundJob.perform_async(event.id)
    rescue ActiveRecord::RecordNotUnique
      # A redelivery of an event whose enqueue failed (Meta retried because we answered 500) must not be lost.
      pending = WhatsappInboundEvent.find_by(event_key: key, processed_at: nil)
      WhatsappInboundJob.perform_async(pending.id) if pending
    end
    private_class_method :changes, :record
  end
end
