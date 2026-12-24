module Api
  module V1
    module Access
      # The Access::Scope a role is given in, which is what the team actions authorize.
      module DestinationScope
        private

        # An unknown branch or company is left to the service, which names the field; for someone without the permission
        # on the whole organization it is a 403 like any other place.
        def destination_scope(company_id, branch_id)
          organization_id = Current.context.organization.id
          branch_company_id = ::Tenancy::Directory.branch_company_id(branch_id) if branch_id
          return ::Access::Scope.branch(organization_id:, company_id: branch_company_id, branch_id:) if branch_company_id
          return ::Access::Scope.company(organization_id:, company_id:) if company_id

          ::Access::Scope.organization(organization_id)
        end
      end
    end
  end
end
