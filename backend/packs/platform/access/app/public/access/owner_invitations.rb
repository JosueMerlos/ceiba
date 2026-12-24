module Access
  # The invitation to own an organization, which only a platform operator sends: at signup, from the back-office, or from
  # the console when one was revoked or mistyped:
  #
  #   Access::OwnerInvitations.invite(organization:, email:, full_name:, operator_id: Backoffice::Staff id)
  module OwnerInvitations
    Summary = Data.define(:email, :full_name, :status, :expires_at)

    module_function

    # For an organization with no owner and no unaccepted owner invitation.
    def invite(organization:, email:, full_name:, operator_id:)
      Tenancy.with_context(organization:) do
        Tenancy::LockOrganization.call(organization.id)
        raise Invitations::Errors::OwnerExists, "La organización ya tiene dueño" if Invitations::Ownership.taken?
        raise Invitations::Errors::AlreadyPending, "Ya hay una invitación al dueño" if unaccepted.exists?

        Invitations::Issue.call(
          inviter: Invitations::Inviter.staff(operator_id), email:, full_name:,
          destination: Invitations::Destination.resolve(Invitations::Ownership::ROLE, company_id: nil, branch_id: nil)
        )
      end
    end

    def resend(organization_id:, operator_id:)
      in_organization(organization_id) do
        Invitations::Resend.call(inviter: Invitations::Inviter.staff(operator_id), invitation_id: unaccepted.first!.id)
      end
    end

    def revoke(organization_id:, operator_id:)
      in_organization(organization_id) do
        Invitations::Revoke.call(inviter: Invitations::Inviter.staff(operator_id), invitation_id: unaccepted.first!.id)
      end
    end

    # { organization_id => Summary } of the organizations still waiting for their owner.
    def summaries(organization_ids)
      MembershipDirectory.owner_invitations_of(organization_ids).to_h do |invitation|
        [ invitation.organization_id, Summary.new(email: invitation.email, full_name: invitation.full_name, status: invitation.status, expires_at: invitation.expires_at) ]
      end
    end

    def unaccepted_organization_ids = MembershipDirectory.organization_ids_awaiting_their_owner

    def unaccepted = Invitation.pending_or_expired.joins(:role).where(roles: { key: Invitations::Ownership::ROLE })

    def in_organization(organization_id, &) = Tenancy.with_context(organization: Tenancy::Directory.organization!(organization_id), &)
    private_class_method :unaccepted, :in_organization
  end
end
