module Api
  module Platform
    module Backoffice
      class NoShowBaselinesController < ::Api::Platform::BaseController
        def update
          percent = typed_params(percent: Integer)[:percent]
          raise ActionController::BadRequest, "percent debe ser un entero" if percent.nil?

          render_change(percent)
        end

        def destroy = render_change(nil)

        private

        def render_change(percent)
          result = ::Tenancy::ChangeNoShowBaseline.call(organization_id: params[:organization_id], percent:)
          render json: { data: { percent: result.organization.baseline_no_show_percent, changed: result.changed } }
        end
      end
    end
  end
end
