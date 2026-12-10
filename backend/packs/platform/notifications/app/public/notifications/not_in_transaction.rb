module Notifications
  # deliver writes the request and publishes it through the outbox: without a transaction there is no atomicity with the
  # caller's change (the same guard as Events.publish).
  class NotInTransaction < Error
    def initialize(msg = "Notifications.deliver requiere una transacción abierta") = super
  end
end
