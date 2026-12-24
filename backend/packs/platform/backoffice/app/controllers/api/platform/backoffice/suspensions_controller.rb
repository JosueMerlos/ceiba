module Api
  module Platform
    module Backoffice
      class SuspensionsController < ::Api::Platform::BaseController
        def create
          values = typed_params(reason: String)
          render_change ::Tenancy::ChangeOrganizationStatus.suspend(organization_id: params[:organization_id], reason: values[:reason])
        end

        def destroy = render_change(::Tenancy::ChangeOrganizationStatus.reactivate(organization_id: params[:organization_id]))

        private

        def render_change(result)
          render json: { data: { status: result.organization.status, changed: result.changed } }
        end
      end
    end
  end
end
