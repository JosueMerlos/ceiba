module Notifications
  # A way to reach a customer (email now; WhatsApp next). A channel registers itself by class name with
  # Notifications::Channels.register from config.to_prepare and implements:
  #
  # - `key`: "email" | "whatsapp".
  # - `provider`: what the delivery log records ("smtp", "meta").
  # - `address_for(contact)`: the customer's address on this channel, or nil when they cannot be reached here.
  # - `render(company:, key:, data:)`: the message for this channel (by default the company's editable template).
  # - `deliver(delivery:, contact:, message:)`: sends `message` (a Notifications::Message) and returns the provider's message
  #   id. A permanent refusal raises Notifications::DeliveryFailed; anything else is retried. It runs inside the delivery's
  #   transaction, as the last step, so it must not write to the database itself.
  class Channel
    def key = raise(NotImplementedError)
    def provider = raise(NotImplementedError)
    def address_for(_contact) = raise(NotImplementedError)
    def render(company:, key:, data:) = Templates.render(company:, key:, channel: self.key, data:)
    def deliver(delivery:, contact:, message:) = raise(NotImplementedError)
  end
end
