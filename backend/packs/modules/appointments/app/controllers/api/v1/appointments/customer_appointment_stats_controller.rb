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

          since = ::Customers::Lookup.restored_at(id: params[:customer_id], company: Current.context.company)
          figures = ::Appointments::CustomerStats.call(branch: Current.context.branch, customer_id: params[:customer_id], since:)
          render json: { data: { **figures.to_h, last_visit_at: figures.last_visit_at&.utc&.iso8601(3) } }
        end
      end
    end
  end
end
