module Api
  module V1
    module Appointments
      # The business overview of the company or of one of its branches. The reach comes only from the route and the policy
      # scope: no parameter can widen it.
      class SummariesController < ::Api::BaseController
        include ::Modules::RequiresModule
        include ::Appointments::RequestParams

        include ::Api::ThrottledResponse

        requires_module :appointments
        # One counter per person, across organizations and both routes.
        rate_limit to: RateLimiting.limit(:reports), within: RateLimiting.period(:reports),
          by: -> { Current.principal.id }, with: -> { render_limited(:reports) },
          store: Rack::Attack.cache.store, scope: "reports", if: -> { Rack::Attack.enabled }

        def show
          authorize Current.context.company, :show?, policy_class: ::Appointments::SummaryPolicy
          render_summary(countable_branches)
        end

        def show_in_branch
          authorize Current.context.branch, :show_in_branch?, policy_class: ::Appointments::SummaryPolicy
          render_summary([ Current.context.branch ])
        end

        private

        def countable_branches
          @countable_branches ||= policy_scope(::Tenancy::Directory.branches, policy_scope_class: ::Appointments::SummaryPolicy::Scope)
                                  .order(:name, :id).to_a
        end

        def render_summary(branches)
          reject_repeated_query_params(%w[period date])
          result = ::Appointments::Summary.call(company: Current.context.company, branches:, unit: period_param, date: date_param)
          render json: ::Appointments::SummaryResponse.call(result, branches:, available: countable_branches)
        rescue ::Appointments::Summary::PeriodOutOfRange
          raise ActionController::BadRequest, "date must be in a period between 2000 and today"
        end

        def period_param
          value = optional_query_param(:period) || "month"
          raise ActionController::BadRequest, "period is not valid" unless ::Appointments::Summary::Period::UNITS.include?(value)

          value
        end

        def date_param
          value = optional_query_param(:date)
          value && date(value, :date)
        end
      end
    end
  end
end
