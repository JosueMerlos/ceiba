module Access
  # For `index?` and `transfer?` the record is irrelevant or the organization's scope; for a membership it is the
  # Access::Scope where it gives its role. Which roles can be given there is decided by the service.
  class MembershipPolicy < BasePolicy
    def index? = !principal.reach("platform.membership.read").none?
    def update? = can?("platform.membership.manage", record)
    alias_method :destroy?, :update?
    def transfer? = can?("platform.organization.transfer", record)

    class Scope < BasePolicy::Scope
      def resolve
        reach = reach("platform.membership.read")
        reach.organization? ? scope.all : scope.where(company_id: reach.company_ids).or(scope.where(branch_id: reach.branch_ids))
      end
    end
  end
end
