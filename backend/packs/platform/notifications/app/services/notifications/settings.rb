module Notifications
  # The address messages are sent from; the visible name is always the company's. Read when sending, so a production
  # process without it fails naming the key instead of sending from a made-up address.
  module Settings
    DEVELOPMENT_FROM = "citas@ceiba.localhost".freeze

    module_function

    def from_address
      ENV.fetch("NOTIFICATIONS_FROM_ADDRESS") do
        raise KeyError, "Falta NOTIFICATIONS_FROM_ADDRESS" if Rails.env.production?

        DEVELOPMENT_FROM
      end
    end
  end
end
