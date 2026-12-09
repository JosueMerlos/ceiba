module Notifications
  # Why a message is sent. Each purpose declares whether it needs the customer's consent per channel: reminders do; the
  # booking confirmation is part of the service the customer just asked for and is always sent.
  module Purposes
    ALL = {
      "appointment_reminders" => { consent: true },
      "appointment_confirmation" => { consent: false }
    }.freeze

    module_function

    def all = ALL.keys
    def with_consent = ALL.select { |_key, purpose| purpose[:consent] }.keys

    def requires_consent?(purpose)
      ALL.fetch(purpose) { raise ArgumentError, "Finalidad desconocida: #{purpose.inspect}" }[:consent]
    end
  end
end
