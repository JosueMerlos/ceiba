module Api
  module V1
    module Appointments
      # A customer's appointment history at the route's branch, for the customer profile. Only the branch's appointments: what
      # happened at other branches belongs to whoever acts from them. An archived customer keeps their history.
      class CustomerAppointmentsController < ::Api::BaseController
        include ::Modules::RequiresModule
        include ::Appointments::RequestParams

        # `when` splits the history: each value is the scope that keeps its half and the order it reads in (upcoming ones
        # soonest first, past ones newest first). Without it, everything newest first.
        WHEN = { "upcoming" => [ :upcoming_at, :asc ], "past" => [ :past_at, :desc ] }.freeze

        requires_module :appointments

        def index
          authorize Current.context.branch, :customer_history?, policy_class: ::Appointments::AppointmentPolicy
          raise ActiveRecord::RecordNotFound unless ::Customers::Lookup.exists_id?(id: params[:customer_id], company: Current.context.company)

          reject_repeated_query_params(%w[when])
          scope_name, direction = WHEN.fetch(history_filter, [ nil, :desc ])
          page = ::Api::Pagination::Cursor.paginate(history(scope_name), limit: params[:limit], after: params[:after], order: { starts_at: direction })
          render json: { data: serialize(page.records), page: page.meta }
        end

        private

        # An empty `when` is a mistake, not "no filter".
        def history_filter
          return unless params.key?(:when)

          value = params[:when]
          raise ActionController::BadRequest, "when must be upcoming or past" unless value.is_a?(String) && WHEN.key?(value)

          value
        end

        def history(scope_name)
          since = ::Customers::Lookup.restored_at(id: params[:customer_id], company: Current.context.company)
          scope = ::Appointments::Appointment.of_customer_at(Current.context.branch, params[:customer_id], since:).includes(:services_snapshot)
          scope_name ? scope.public_send(scope_name, Time.current) : scope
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
