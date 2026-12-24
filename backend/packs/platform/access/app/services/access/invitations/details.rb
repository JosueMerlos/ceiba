module Access
  module Invitations
    # What the page of an invitation shows before accepting. Takes no lock.
    module Details
      def self.call(token)
        OpenInvitation.call(token, lock: false) do |invitation, organization|
          company = invitation.company_id && Tenancy::Directory.company!(invitation.company_id)
          branch = invitation.branch_id && Tenancy::Directory.branch!(invitation.branch_id, company_id: invitation.company_id)
          {
            organization_name: organization.name, role_key: invitation.role_key,
            company_name: company&.name, branch_name: branch&.name,
            invited_by: InviterName.for(invitation), email: invitation.email, full_name: invitation.full_name,
            expires_at: invitation.expires_at, account_exists: !::Identity::UserDirectory.id_by_email(invitation.email).nil?
          }
        end
      end
    end
  end
end
