module Access
  module Invitations
    # Gives the role and closes the invitation, as the person accepting it. Inside the locked context of OpenInvitation.
    module Completion
      module_function

      def call(invitation:, organization:, user:)
        ::Current.set(principal: user) do
          grant(invitation, organization, user)
          invitation.update!(accepted_at: Time.current, accepted_user_id: user.id)
          Audit.record(action: "invitation.accepted", subject: invitation, after: invitation.audit_summary, actor: user)
        end
        # A second owner must fail here, not at COMMIT, after the answer was built.
        ApplicationRecord.connection.execute("SET CONSTRAINTS enforce_single_org_owner IMMEDIATE") if Ownership.invitation?(invitation)
      end

      def grant(invitation, organization, user)
        company = invitation.company_id && Tenancy::Directory.company!(invitation.company_id)
        branch = invitation.branch_id && Tenancy::Directory.branch!(invitation.branch_id, company_id: invitation.company_id)
        GrantRole.call(user:, role_key: invitation.role_key, organization:, company: (company unless branch), branch:)
      end
      private_class_method :grant
    end
  end
end
