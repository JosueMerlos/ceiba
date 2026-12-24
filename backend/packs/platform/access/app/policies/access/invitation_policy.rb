module Access
  # The record is the Access::Scope where the invitation gives its role: the permission is held per company or branch.
  # Which roles can be given there is decided by the invitation itself.
  class InvitationPolicy < BasePolicy
    def create? = can?("platform.membership.invite", record)
    alias_method :resend?, :create?
    alias_method :destroy?, :create?
  end
end
