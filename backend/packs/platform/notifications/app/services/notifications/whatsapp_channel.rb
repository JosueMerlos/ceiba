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

    # Records which tenant sent the accepted message, so the webhook can route its statuses and replies.
    def deliver(delivery:, contact:, message:)
      to = address_for(contact)
      message_id = message.name ? @client.send_template(to:, name: message.name, language: message.language, params: message.params, buttons: message.buttons) : @client.send_text(to:, body: message.text)
      WhatsappMessageRoute.create!(provider_message_id: message_id, organization_id: delivery.organization_id, company_id: delivery.company_id,
                                   delivery_id: delivery.id, recipient_digest: RecipientDigest.call(to), sent_at: Time.current)
      message_id
    end
  end
end
