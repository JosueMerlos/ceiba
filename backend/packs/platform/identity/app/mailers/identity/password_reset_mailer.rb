module Identity
  # The account is the person's, not an organization's, so it is branded as Ceiba.
  class PasswordResetMailer < ApplicationMailer
    prepend_view_path File.expand_path("../../views", __dir__)
    layout false

    def reset(user:, link:)
      @branding = Tenancy::MessageBranding.ceiba
      @first_name = user.full_name.split.first
      @link = link

      mail(to: user.email, from: email_address_with_name(ApplicationMailer.sender_address, @branding.name), subject: "Restablezca su contraseña de Ceiba")
    end
  end
end
