class ApplicationMailer < ActionMailer::Base
  DEVELOPMENT_FROM = "citas@ceiba.localhost".freeze

  default from: "from@example.com"
  layout "mailer"

  # Read when sending, so a production process without it fails naming the key instead of sending from a made-up address.
  def self.sender_address
    ENV.fetch("NOTIFICATIONS_FROM_ADDRESS") do
      raise KeyError, "Falta NOTIFICATIONS_FROM_ADDRESS" if Rails.env.production?

      DEVELOPMENT_FROM
    end
  end
end
