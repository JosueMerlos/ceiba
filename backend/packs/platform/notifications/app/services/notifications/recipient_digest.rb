module Notifications
  # Keyed HMAC-SHA256 of a phone number's digits: lets the webhook match a reply to the companies that wrote to that number
  # without storing the number. Digits only, because Meta sends "50588001234" where the customer record has "+50588001234".
  # The key derives from secret_key_base: rotating it only orphans routes younger than their 60-day retention.
  module RecipientDigest
    SALT = "notifications.whatsapp.recipient_digest".freeze

    module_function

    def call(phone)
      digits = phone.to_s.gsub(/\D/, "")
      return if digits.empty?

      OpenSSL::HMAC.hexdigest("SHA256", key, digits)
    end

    def key = Rails.application.key_generator.generate_key(SALT, 32)
  end
end
