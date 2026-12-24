module Access
  module Invitations
    # Who sends an invitation: a panel user (bound by the roles below their own) or a platform operator (who only invites
    # the first owner). Doubles as the audit actor.
    Inviter = Data.define(:actor_type, :id) do
      def self.user(id) = new(actor_type: "user", id:)
      def self.staff(id) = new(actor_type: "platform_staff", id:)

      def staff? = actor_type == "platform_staff"

      # The operator is bound by no matrix; a user's authority is read now, not from the request's principal.
      def may_give?(role_key, company_id:, branch_id:)
        staff? || GrantableRoles.allowed?(id, role_key, company_id:, branch_id:)
      end

      def ensure_may_give!(role_key, company_id:, branch_id:)
        raise Pundit::NotAuthorizedError, "No puede dar ese rol en ese alcance" unless may_give?(role_key, company_id:, branch_id:)
      end
    end
  end
end
