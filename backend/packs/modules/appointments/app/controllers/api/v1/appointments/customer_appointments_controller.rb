module Api
  module V1
    module Appointments
      # A customer's appointment history at the route's branch, for the customer profile. Only the branch's appointments: what
      # happened at other branches belongs to whoever acts from them. An archived customer keeps their history.
      class CustomerAppointmentsController < ::Api::BaseController
        include ::Modules::RequiresModule
        include ::Appointments::RequestParams

        # `when` splits the history: upcoming ones soonest first, past ones newest first. Without it, everything newest first.
        ORDERS = { "upcoming" => :asc, "past" => :desc }.freeze

        requires_module :appointments

        def index
          authorize Current.context.branch, :customer_history?, policy_class: ::Appointments::AppointmentPolicy
          raise ActiveRecord::RecordNotFound unless ::Customers::Lookup.exists_id?(id: params[:customer_id], company: Current.context.company)

          reject_repeated_query_params(%w[when])
          filter = history_filter
          page = ::Api::Pagination::Cursor.paginate(history(filter), limit: params[:limit], after: params[:after], order: { starts_at: ORDERS.fetch(filter, :desc) })
          render json: { data: serialize(page.records), page: page.meta }
        end

        private

        # An empty `when` is a mistake, not "no filter".
        def history_filter
          return unless params.key?(:when)

          value = params[:when]
          raise ActionController::BadRequest, "when must be upcoming or past" unless value.is_a?(String) && ORDERS.key?(value)

          value
        end

        def history(filter)
          scope = ::Appointments::Appointment.of_customer_at(Current.context.branch, params[:customer_id]).includes(:services_snapshot)
          now = Time.current
          { "upcoming" => scope.upcoming_at(now), "past" => scope.past_at(now) }.fetch(filter, scope)
        end

        def serialize(appointments)
          service_ids = appointments.flat_map { it.services_snapshot.map(&:service_id) }.uniq
          names = {
            professional_names: ::Appointments::Professional.where(id: appointments.map(&:professional_id).uniq).pluck(:id, :display_name).to_h,
            service_names: ::Appointments::Service.where(id: service_ids).pluck(:id, :name).to_h
          }
          ::Appointments::CustomerAppointmentSerializer.new(appointments, params: names).serializable_hash
        end
      end
    end
  end
end
