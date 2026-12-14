module Notifications
  # The WhatsApp channel (Meta Cloud API). The address is the customer's phone; the message is an approved template or, for a
  # reply inside the customer's 24 h window, a free text.
  class WhatsappChannel < Channel
    def initialize(client: nil, settings: WhatsappSettings.current)
      @settings = settings
      @client = client || WhatsappClient.new(settings:)
    end

    def key = "whatsapp"
    def provider = "meta"
    def address_for(contact) = contact.phone_e164.presence

    def render(company:, key:, data:) = WhatsappTemplates.render(company:, key:, data:, settings: @settings)

    def deliver(delivery:, contact:, message:)
      to = address_for(contact)
      return @client.send_text(to:, body: message.text) unless message.name

      @client.send_template(to:, name: message.name, language: message.language, params: message.params, buttons: message.buttons)
    end
  end
end
