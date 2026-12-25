module Api
  module Platform
    module Backoffice
      # The pilots' figures. No support access is needed: they hold no customer data.
      class MetricsController < ::Api::Platform::BaseController
        include ::Api::ThrottledResponse

        # Each request aggregates every business: the same budget per person as the other reports.
        rate_limit to: RateLimiting.limit(:reports), within: RateLimiting.period(:reports),
          by: -> { Current.principal.id }, with: -> { render_limited(:reports) },
          store: Rack::Attack.cache.store, scope: "reports", if: -> { Rack::Attack.enabled }

        def index = render json: { data: ::Backoffice::BusinessMetrics.index(period: period_param("4_weeks")) }

        def show
          render json: { data: ::Backoffice::BusinessMetrics.show(params[:organization_id], period: period_param("8_weeks")) }
        end

        private

        def period_param(default)
          raise ActionController::BadRequest, "period must be a single value" if Rack::Utils.parse_query(request.query_string)["period"].is_a?(Array)

          value = params.fetch(:period, default)
          raise ActionController::BadRequest, "period is not valid" unless value.is_a?(String) && ::Backoffice::BusinessMetrics::PERIODS.key?(value)

          value
        end
      end
    end
  end
end
