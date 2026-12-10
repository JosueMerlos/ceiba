module Notifications
  # Renders a Notifications::Message as a branded email: tables and inline styles only, because email clients drop
  # stylesheets. The display name is sanitized so a brand name can never add a header.
  class Mailer < ApplicationMailer
    prepend_view_path File.expand_path("../../views", __dir__)
    layout false

    def message_email(to:, branding:, message:)
      @branding = branding
      @message = message
      mail(to:, from: email_address_with_name(Settings.from_address, branding.name.gsub(/[[:cntrl:]]/, " ").squish), subject: message.subject)
    end
  end
end
