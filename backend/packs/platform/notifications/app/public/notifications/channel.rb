module Notifications
  # A way to reach a customer (email, WhatsApp). A channel registers itself by class name with
  # Notifications::Channels.register from config.to_prepare and implements:
  #
  # - `key`: "email" | "whatsapp".
  # - `provider`: what the delivery log records ("smtp", "meta").
  # - `address_for(contact)`: the customer's address on this channel, or nil when they cannot be reached here.
  # - `available?(company:, key:)`: whether this channel has the template (by default the company's or the platform's).
  # - `render(company:, key:, data:)`: the message for this channel (by default the company's editable template).
  # - `deliver(delivery:, contact:, message:)`: sends the rendered `message` and returns the provider's message id. A
  #   permanent refusal raises Notifications::DeliveryFailed; anything else is retried. It runs inside the delivery's
  #   transaction, as the last step, so it must not write to the database itself.
  # - `after_sent(delivery:, contact:, message_id:)`: optional bookkeeping of an accepted message, in the same transaction
  #   as marking the delivery sent (a failure there repeats the message, like a failed COMMIT would).
  class Channel
    def key = raise(NotImplementedError)
    def provider = raise(NotImplementedError)
    def address_for(_contact) = raise(NotImplementedError)
    def available?(company:, key:) = Templates.available?(company:, key:, channel: self.key)
    def render(company:, key:, data:) = Templates.render(company:, key:, channel: self.key, data:)
    def deliver(delivery:, contact:, message:) = raise(NotImplementedError)
    def after_sent(delivery:, contact:, message_id:) = nil
  end
end
