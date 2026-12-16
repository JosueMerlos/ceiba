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
        # (writable), the module gate, the company's doors, the idempotency key, then the shape and the branch's doors. The answer
        # carries the token of a signed link to see, move or cancel the appointment (never its reminders: whoever booked only
        # proved they know a phone).
        class AppointmentsController < ::Api::BaseController
          include ::Modules::RequiresModule
          include ::Idempotency::Idempotent
          include ::Appointments::RequestParams
          include ::Appointments::PublicCompany

          # Enough to tell the browser apart; an anonymous caller must not inflate an evidence table kept for years.
          EVIDENCE_USER_AGENT_BYTES = 512

          skip_authentication!
          skip_authorization!(reason: "endpoint anónimo: no hay principal; reserva una cita de una empresa con la reserva pública activa y no devuelve datos del cliente", only: :create)
          requires_module :appointments
          public_company doors: :booking, writable: true
          idempotent :create, required: true
          public_visible_errors %i[customer.full_name blank], %i[customer.full_name too_short], %i[customer.full_name too_long],
                                %i[customer.phone blank], %i[customer.phone invalid], %i[customer.email invalid], %i[customer.email too_long],
                                %i[reminders.email email_required], %i[notes too_long], %i[starts_at in_the_past], %i[starts_at not_on_minute], %i[professional_id any_not_allowed],
                                on: [ ::Appointments::Availability::InvalidRequest, ::Appointments::InvalidBooking ]
          # The panel may say the person is busy in another company of the group; an anonymous visitor only learns the slot is gone.
          rescue_from(::Appointments::PersonUnavailable) { render_problem(::Appointments::SlotUnavailable.new) }

          def create
            values = booking_params
            company = Current.context.company
            opening = ::Appointments::PublicAvailability::Gate.open!(company:, branch_id: values[:branch_id], service_ids: values[:service_ids],
                                                                    professional_id: values[:professional_id])
            # The link is issued with the booking or not at all: an answer without it could not be replayed with one.
            appointment, manage_token = ApplicationRecord.transaction do
              booked = ::Appointments::PublicBooking.call(company:, **opening.to_h, starts_at: values[:starts_at], customer: values[:customer],
                                                          notes: values[:notes], reminders: values[:reminders],
                                                          evidence: { ip: request.remote_ip, user_agent: evidence_user_agent }.compact)
              [ booked, ::Appointments::ManageLink.issue!(appointment: booked, origin: ::Appointments::ManageLink::BOOKING, now: Time.current) ]
            end
            render json: { data: serialize(appointment, opening), manage_token: }, status: :created
          end

          private

          def booking_params
            values = typed_params(branch_id: String, professional_id: String, starts_at: String, notes: String)
            %i[branch_id professional_id starts_at].each { |name| raise ActionController::ParameterMissing, name if values[name].blank? }
            { branch_id: uuid(values[:branch_id], :branch_id), professional_id: professional_param(values[:professional_id]),
              starts_at: instant(values[:starts_at], :starts_at), notes: values[:notes], service_ids:, customer:, reminders: }
          end

          def service_ids
            raw = request.request_parameters["service_ids"]
            raise ActionController::ParameterMissing, :service_ids if raw.blank?
            raise ActionController::BadRequest, "service_ids must be a list of UUIDs" unless raw.is_a?(Array)

            bounded_distinct!(uuid_list(raw, :service_ids), :service_ids, max: ::Appointments::Availability::MAX_SERVICES)
          end

          def customer
            raw = request.request_parameters["customer"]
            raise ActionController::ParameterMissing, :customer unless raw.is_a?(Hash)

            strict_object(raw, %w[full_name phone email], name: :customer) { |value| value.nil? || value.is_a?(String) }
          end

          def reminders
            raw = request.request_parameters.fetch("reminders", {})
            raise ActionController::BadRequest, "reminders must be an object" unless raw.is_a?(Hash)

            strict_object(raw, %w[whatsapp email], name: :reminders) { |value| value.nil? || [ true, false ].include?(value) }
          end

          # Only the consent insert would choke on a NUL or invalid UTF-8 (the audit cuts earlier), and that insert only runs for
          # phones without a consent: cleaned here, a hostile header answers the same for every phone.
          def evidence_user_agent
            request.user_agent.to_s.dup.force_encoding(Encoding::UTF_8).scrub("").delete("\u0000")
                   .truncate_bytes(EVIDENCE_USER_AGENT_BYTES, omission: "").presence
          end

          def serialize(appointment, opening)
            names = opening.services.to_h { [ it.id, it.name ] }
            ::Appointments::PublicAppointmentSerializer.new(appointment, params: { branch: opening.branch, professional: opening.professional.professional,
                                                                                   service_names: names }).serializable_hash
          end
        end
      end
    end
  end
end
