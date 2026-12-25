module Appointments
  # The business overview, revenue included, is for whoever may count appointments. That permission does not fold a branch
  # grant up into the company, so the company route also admits who may count in at least one of its branches.
  class SummaryPolicy < Access::BasePolicy
    def show? = can?("appointments.appointment.count", context_scope(:company)) || Scope.new(principal, ::Tenancy::Directory.branches).resolve.exists?

    def show_in_branch? = can?("appointments.appointment.count", context_scope(:branch))

    # The branches of the context company where the principal may count: a company or organization grant covers them all.
    class Scope < Access::BasePolicy::Scope
      def resolve
        company = Current.context.company
        branches = scope.where(company_id: company.id)
        branches.where(id: branches.ids.select { counts_in?(company, it) })
      end

      private

      def counts_in?(company, branch_id)
        branch = Access::Scope.branch(organization_id: company.organization_id, company_id: company.id, branch_id:)
        principal.can?("appointments.appointment.count", branch)
      end
    end
  end
end
