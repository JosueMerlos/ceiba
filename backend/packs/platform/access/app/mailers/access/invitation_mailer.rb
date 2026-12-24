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
      @expires_on = invitation.expires_at.in_time_zone(time_zone(invitation)).to_date
      @link = link
      @organization_name = ActsAsTenant.current_tenant.name
      @role_label = I18n.t("access.roles.#{invitation.role_key}")
      # An account may carry any name: here it gets the same room as the invited one.
      @inviter_name = single_line(inviter_name(invitation)).truncate(120)

      mail(to: invitation.email, from: email_address_with_name(ApplicationMailer.sender_address, sender_name), subject: "Invitación a #{single_line(company ? @branding.name : @organization_name)} en Ceiba")
    end

    private

    # The invitee reads a date in the place they are going to; a role wider than a branch takes the oldest one's zone.
    def time_zone(invitation)
      branches = Tenancy::Directory.branches
      branch = (invitation.branch_id && branches.find_by(id: invitation.branch_id)) ||
        (invitation.company_id && branches.where(company_id: invitation.company_id).order(:created_at).first) ||
        branches.order(:created_at).first
      branch&.time_zone || "UTC"
    end

    def sender_name = single_line(@branding.name)

    # A name typed by someone can never add a header.
    def single_line(text) = text.gsub(/[[:cntrl:]]/, " ").squish

    def inviter_name(invitation) = Invitations::InviterName.for(invitation)
  end
end
