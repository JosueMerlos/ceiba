module Api
  module V1
    module Appointments
      # Overrides of a company's services seen from the COMPANY instead of a branch, for the "varies in N branches" label.
      # The listing is the union of what the per-branch endpoints already return: each principal gets only the branches
      # where it can read the catalog, so this route never widens anyone's access.
      class CompanyServiceOverridesController < ::Api::BaseController
        include ::Modules::RequiresModule

        requires_module :appointments

        def index
          authorize company_overrides, :index?, policy_class: ::Appointments::CompanyServiceOverridePolicy
          overrides = policy_scope(company_overrides, policy_scope_class: ::Appointments::CompanyServiceOverridePolicy::Scope)
          render_page(overrides, serializer: ::Appointments::ServiceOverrideSerializer)
        end

        private

        def company_overrides = ::Appointments::BranchServiceOverride.listable.where(company_id: Current.context.company.id)
      end
    end
  end
end
