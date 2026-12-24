module Api
  module Platform
    module Backoffice
      # Turns a company's module on or off. Also while the organization is suspended.
      class OrganizationModulesController < ::Api::Platform::BaseController
        def update
          enabled = params.expect(:enabled)
          # Only literal JSON true/false: ActiveModel would cast "abc" or "no" to true.
          raise ActionController::BadRequest, "enabled debe ser true o false" unless [ true, false ].include?(enabled)

          organization = ::Tenancy::Directory.organization!(params[:organization_id])
          result = ::Tenancy.with_context(organization:, principal: Current.principal) do
            company = ::Tenancy::Directory.company!(params[:company_id])
            (enabled ? ::Modules::Enable : ::Modules::Disable).call(company:, key: params[:key])
          end
          render json: { data: { key: result.key, enabled:, changed: result.changed } }
        end
      end
    end
  end
end
