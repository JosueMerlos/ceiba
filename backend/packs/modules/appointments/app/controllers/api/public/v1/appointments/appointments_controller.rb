module Api
  module Public
    module V1
      module Appointments
        # Booking from the public page, with no session. Inside this namespace `Appointments` is Api::Public::V1::Appointments: the
        # pack's own constants are always written `::Appointments`.
        #
        # Like the public availability, nothing here describes what is closed: an unknown slug, the module or booking off, another
        # company's branch, and any catalog reason the use case gives (an inactive professional or service, one that does not
        # apply) all answer the same 404. Only what the visitor controls is told apart: their details, the notes, a start in the
        # past or off the minute, and `any` instead of the slot's professional. Order: the company is opened from the slug
        # (writable), the module gate, the company's doors, the idempotency key, then the shape and the branch's doors.
        class AppointmentsController < ::Api::BaseController
          include ::Modules::RequiresModule
          include ::Idempotency::Idempotent
          include ::Appointments::RequestParams
          include ::Appointments::PublicCompany

          VISIBLE_ERRORS = [
            %i[customer.full_name blank], %i[customer.full_name too_short], %i[customer.full_name too_long], %i[customer.phone blank],
            %i[customer.phone invalid], %i[customer.email invalid], %i[customer.email too_long], %i[notes too_long],
            %i[starts_at in_the_past], %i[starts_at not_on_minute], %i[professional_id any_not_allowed]
          ].freeze

          skip_authentication!
          skip_authorization!(reason: "endpoint anónimo: no hay principal; reserva una cita de una empresa con la reserva pública activa y no devuelve datos del cliente", only: :create)
          requires_module :appointments
          before_action { ::Appointments::PublicAvailability::Gate.open_company!(Current.context.company) }
          # Registered after the gate so it runs BEFORE it: the gate reads the company from the context this opens.
          public_company writable: true
          idempotent :create, required: true
          rescue_from ::Appointments::Availability::InvalidRequest, ::Appointments::InvalidBooking, with: :render_booking_invalid
          # The panel may say the person is busy in another company of the group; an anonymous visitor only learns the slot is gone.
          rescue_from(::Appointments::PersonUnavailable) { render_problem(::Appointments::SlotUnavailable.new) }

          def create
            values = booking_params
            company = Current.context.company
            opening = ::Appointments::PublicAvailability::Gate.open!(company:, branch_id: values[:branch_id], service_ids: values[:service_ids],
                                                                    professional_id: values[:professional_id])
            appointment = ::Appointments::PublicBooking.call(company:, **opening.to_h, starts_at: values[:starts_at], customer: values[:customer],
                                                             notes: values[:notes])
            render json: { data: serialize(appointment, opening) }, status: :created
          end

          private

          def booking_params
            values = typed_params(branch_id: String, professional_id: String, starts_at: String, notes: String)
            %i[branch_id professional_id starts_at].each { |name| raise ActionController::ParameterMissing, name if values[name].blank? }
            reminders
            { branch_id: uuid(values[:branch_id], :branch_id), professional_id: professional_param(values[:professional_id]),
              starts_at: instant(values[:starts_at], :starts_at), notes: values[:notes], service_ids:, customer: }
          end

          def service_ids
            raw = request.request_parameters["service_ids"]
            raise ActionController::ParameterMissing, :service_ids if raw.blank?
            raise ActionController::BadRequest, "service_ids must be a list of UUIDs" unless raw.is_a?(Array)

            ids = uuid_list(raw, :service_ids)
            raise ActionController::BadRequest, "service_ids must have at most #{::Appointments::Availability::MAX_SERVICES} items" if ids.size > ::Appointments::Availability::MAX_SERVICES
            raise ActionController::BadRequest, "service_ids must not repeat" if ids.uniq.size != ids.size

            ids
          end

          def customer
            raw = request.request_parameters["customer"]
            raise ActionController::ParameterMissing, :customer unless raw.is_a?(Hash)

            scalars(raw, %w[full_name phone email], name: :customer) { |value| value.nil? || value.is_a?(String) }
          end

          def reminders
            raw = request.request_parameters.fetch("reminders", {})
            raise ActionController::BadRequest, "reminders must be an object" unless raw.is_a?(Hash)

            scalars(raw, %w[whatsapp email], name: :reminders) { |value| value.nil? || [ true, false ].include?(value) }
          end

          def scalars(raw, keys, name:)
            unknown = raw.keys - keys
            raise ActionController::BadRequest, "#{name} has unknown keys: #{unknown.join(', ')}" if unknown.any?

            values = raw.slice(*keys)
            bad = values.reject { |_key, value| yield(value) && !value.to_s.include?("\u0000") }.keys
            raise ActionController::BadRequest, "#{name} has invalid values: #{bad.join(', ')}" if bad.any?

            values.symbolize_keys
          end

          def serialize(appointment, opening)
            names = opening.services.to_h { [ it.id, it.name ] }
            ::Appointments::PublicAppointmentSerializer.new(appointment, params: { branch: opening.branch, professional: opening.professional.professional,
                                                                                   service_names: names }).serializable_hash
          end

          def render_booking_invalid(error)
            visible = error.errors.all? { VISIBLE_ERRORS.include?([ it[:field].to_sym, it[:code].to_sym ]) }
            render_problem(visible ? error : ::Appointments::PublicAvailability::Closed.new)
          end
        end
      end
    end
  end
end
