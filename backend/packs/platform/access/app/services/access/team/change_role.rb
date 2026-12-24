module Access
  module Team
    # Changes a membership in place: the actor must be able to give both what it had and what it gets.
    module ChangeRole
      def self.call(actor_id:, membership_id:, role_key:, company_id:, branch_id:)
        membership = LockedMembership.call(actor_id:, membership_id:)
        destination = Invitations::Destination.resolve(role_key, company_id:, branch_id:)
        Invitations::Inviter.user(actor_id).ensure_may_give!(destination.role_key, company_id: destination.company_id, branch_id: destination.branch_id)

        attributes = { role_id: destination.role.id, company_id: destination.company_id, branch_id: destination.branch_id }
        return membership if attributes.all? { |name, value| membership[name] == value }
        if Membership.exists?(attributes.merge(user_id: membership.user_id))
          raise Invitations::Errors::MembershipExists, "Esa persona ya tiene ese rol"
        end

        before = LockedMembership.summary(membership)
        membership.update!(role: destination.role, company_id: destination.company_id, branch_id: destination.branch_id)
        Audit.record(action: "membership.changed", subject: membership, before:, after: LockedMembership.summary(membership))
        membership
      end
    end
  end
end
