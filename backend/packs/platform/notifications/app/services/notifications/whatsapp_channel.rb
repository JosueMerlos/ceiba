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

    # WhatsApp templates are approved at Meta, not edited per company.
    def available?(company:, key:) = WhatsappTemplates.defined?(key)
    def render(company:, key:, data:) = WhatsappTemplates.render(company:, key:, data:, settings: @settings)

    def deliver(delivery:, contact:, message:)
      to = address_for(contact)
      return @client.send_text(to:, body: message.text) unless message.name

      @client.send_template(to:, name: message.name, language: message.language, params: message.params, buttons: message.buttons,
                            url_buttons: message.url_buttons)
    end

    # Records which tenant sent the accepted message, so the webhook can route its statuses and replies.
    def after_sent(delivery:, contact:, message_id:)
      WhatsappMessageRoute.create!(provider_message_id: message_id, organization_id: delivery.organization_id, company_id: delivery.company_id,
                                   delivery_id: delivery.id, recipient_digest: RecipientDigest.call(address_for(contact)), sent_at: Time.current)
    end
  end
end
