module Notifications
  # WhatsApp (Meta Cloud API) configuration, read from the environment when sending. Outside production the default mode is
  # `sandbox`: nothing leaves the process and the send is only logged. In `live` mode a missing credential fails naming the
  # key instead of sending with a made-up value.
  class WhatsappSettings
    MODES = %w[sandbox live].freeze
    DEFAULT_API_VERSION = "v26.0".freeze

    def self.current = from(ENV, production: Rails.env.production?)

    def self.from(env, production:) = new(env.to_h, production:)

    def initialize(env, production:)
      @env = env
      @production = production
      @mode = env.fetch("WHATSAPP_MODE") { production ? "live" : "sandbox" }
      raise ArgumentError, "WHATSAPP_MODE debe ser #{MODES.join(' o ')}: #{@mode.inspect}" unless MODES.include?(@mode)
    end

    def sandbox? = @mode == "sandbox"
    def api_version = @env.fetch("WHATSAPP_API_VERSION", DEFAULT_API_VERSION)
    def language = @env.fetch("WHATSAPP_TEMPLATE_LANGUAGE", "es")
    def confirm_button? = @env["WHATSAPP_REMINDER_CONFIRM_BUTTON"] == "true"
    # On only once Meta has approved the `_enlace` templates, which add a URL button to the customer's page.
    def manage_link_button? = @env["WHATSAPP_MANAGE_LINK_BUTTON"] == "true"
    def phone_number_id = required("WHATSAPP_PHONE_NUMBER_ID")
    def access_token = required("WHATSAPP_ACCESS_TOKEN")
    # The webhook's secrets: the Meta app secret signs each POST; the verify token answers Meta's GET subscription check.
    def app_secret = webhook_secret("WHATSAPP_APP_SECRET")
    def verify_token = webhook_secret("WHATSAPP_VERIFY_TOKEN")

    private

    def required(key) = @env[key].presence || raise(KeyError, "Falta #{key}")

    # Outside production a fixed, public development value, so a local webhook can be signed and tested; never a real secret.
    def webhook_secret(key) = @production ? required(key) : @env[key].presence || "ceiba-dev-#{key.downcase.tr('_', '-')}"
  end
end
