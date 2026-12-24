module Access
  # The invitation to join an organization, branded as the company it concerns, or as Ceiba for a role of the whole
  # organization.
  class InvitationMailer < ApplicationMailer
    prepend_view_path File.expand_path("../../views", __dir__)
    layout false

    def invitation(invitation:, link:)
      company = invitation.company_id && Tenancy::Directory.company!(invitation.company_id)
      @branding = company ? Tenancy::MessageBranding.for(company) : Tenancy::MessageBranding.ceiba
      @invitation = invitation
      @link = link
      @organization_name = ActsAsTenant.current_tenant.name
      @role_label = I18n.t("access.roles.#{invitation.role_key}")
      @inviter_name = inviter_name(invitation)

      mail(to: invitation.email, from: email_address_with_name(ApplicationMailer.sender_address, sender_name), subject: "Invitación a #{sender_name} en Ceiba")
    end

    private

    # A brand name can never add a header.
    def sender_name = @branding.name.gsub(/[[:cntrl:]]/, " ").squish

    def inviter_name(invitation) = Invitations::InviterName.for(invitation)
  end
end
