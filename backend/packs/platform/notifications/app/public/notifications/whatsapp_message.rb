module Notifications
  # A rendered WhatsApp message: an approved Meta template (`name`, `language`, ordered `params`, quick-reply `buttons`
  # payloads and `url_buttons`, the suffix each URL button appends to the base approved with the template) or, when `name`
  # is nil, a free text reply (`text`), which Meta only accepts inside the customer's 24 h window.
  WhatsappMessage = Data.define(:name, :language, :params, :buttons, :text, :url_buttons) do
    def initialize(name:, language:, params:, buttons:, text:, url_buttons: []) = super
  end
end
