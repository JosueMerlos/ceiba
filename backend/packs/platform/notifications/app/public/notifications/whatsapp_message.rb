module Notifications
  # A rendered WhatsApp message: an approved Meta template (`name`, `language`, ordered `params`, quick-reply `buttons`
  # payloads) or, when `name` is nil, a free text reply (`text`), which Meta only accepts inside the customer's 24 h window.
  WhatsappMessage = Data.define(:name, :language, :params, :buttons, :text)
end
