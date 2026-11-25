module Appointments
  # Reading the company's service overrides. The permission is asked at the scope of the company: a grant at the company
  # and a branch grant of this permission (it is declared from_descendants) both reach it, which is what lets a branch role
  # use the route. Which ROWS it sees is decided by Scope, branch by branch.
  class CompanyServiceOverridePolicy < Access::BasePolicy
    def index? = can?("appointments.service.read", context_scope(:company))

    # Only the overrides of the branches where the principal can already read the catalog. `reach.company_ids` is NOT
    # usable here: this permission folds a branch grant up into the company, so filtering by company would hand a branch
    # role its sibling branches. Asking `can?` per branch is exactly the union of the per-branch endpoints.
    class Scope < Access::BasePolicy::Scope
      def resolve
        permission_reach = reach("appointments.service.read")
        return scope if permission_reach.organization?

        branch_ids = readable_branch_ids
        branch_ids.empty? ? scope.none : scope.where(branch_id: branch_ids)
      end

      private

      def readable_branch_ids
        company = Current.context.company
        ::Tenancy::Directory.branches.where(company_id: company.id).ids.select do |branch_id|
          principal.can?("appointments.service.read", branch_scope(company, branch_id))
        end
      end

      def branch_scope(company, branch_id)
        Access::Scope.branch(organization_id: company.organization_id, company_id: company.id, branch_id:)
      end
    end
  end
end
