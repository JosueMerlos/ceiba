module Api
  module V1
    module Appointments
      # A customer's figures at the route's branch, for the customer profile: how many appointments, how many were attended,
      # how many were missed and when the last attended one was. Same policy and same branch filter as the history: what
      # happened at other branches belongs to whoever acts from them.
      class CustomerAppointmentStatsController < ::Api::BaseController
        include ::Modules::RequiresModule

        requires_module :appointments

        def show
          authorize Current.context.branch, :customer_history?, policy_class: ::Appointments::AppointmentPolicy
          raise ActiveRecord::RecordNotFound unless ::Customers::Lookup.exists_id?(id: params[:customer_id], company: Current.context.company)

          total, attended, no_show, last_visit_at = figures
          render json: { data: { total:, attended:, no_show:, last_visit_at: last_visit_at&.utc&.iso8601(3) } }
        end

        private

        # ONE aggregate query: the four figures come from the same rows, so they can never disagree with each other.
        # `rescheduled` is left out of `total` because the new appointment already counts; `attended` is the outcome of the
        # ones that were attended, and `last_visit_at` the most recent of those.
        def figures
          ::Appointments::Appointment
            .where(company_id: Current.context.company.id, branch_id: Current.context.branch.id, customer_id: params[:customer_id])
            .pick(
              Arel.sql("COUNT(*) FILTER (WHERE status <> 'rescheduled')"),
              Arel.sql("COUNT(*) FILTER (WHERE status IN ('completed', 'checked_in'))"),
              Arel.sql("COUNT(*) FILTER (WHERE status = 'no_show')"),
              Arel.sql("MAX(starts_at) FILTER (WHERE status IN ('completed', 'checked_in'))")
            )
        end
      end
    end
  end
end
