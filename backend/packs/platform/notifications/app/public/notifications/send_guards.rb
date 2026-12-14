module Notifications
  # The owner of a notice (e.g. the appointments module for a reminder) can veto it at send time, when the reason for it may
  # be gone (the appointment was cancelled or moved). A guard is registered per template key and called with a
  # Notifications::DeliveryInfo inside the sending transaction, right before the provider call; `false` leaves the delivery
  # `skipped_obsolete`. Lives in the application config so development reloads keep it; registering again replaces it.
  module SendGuards
    STORE = Rails.application.config.x.notifications

    module_function

    def register(template_key, guard)
      raise ArgumentError, "La guarda debe responder a call" unless guard.respond_to?(:call)

      STORE.send_guards = registered.merge(template_key.to_s => guard).freeze
    end

    def allow?(info) = registered[info.template_key]&.call(info) != false

    def registered = STORE.send_guards || {}

    # Tests only (registration is global): forgets every guard, or puts back a set saved from `registered`.
    def reset!(guards = {}) = STORE.send_guards = guards.freeze
  end
end
