module Notifications
  # A channel's PERMANENT failure (the provider refused the message): the delivery is marked failed with `code` and is not
  # retried. A transient failure must raise anything else, so Sidekiq retries.
  class DeliveryFailed < Error
    attr_reader :code

    def initialize(code, msg = "El proveedor rechazó el mensaje (#{code})")
      @code = code
      super(msg)
    end
  end
end
