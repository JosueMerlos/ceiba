module Api
  module Public
    module V1
      module Appointments
        # Moves the appointment of a signed link to a free slot from its availability. Moving is booking again through the public
        # channel, so public booking must be open (company and branch). Answers the new appointment and a new link for the page;
        # the link used stops working. Writable, always with an Idempotency-Key scoped to the link. Inside this namespace
        # `Appointments` is Api::Public::V1::Appointments.
        class ManagedReschedulesController < ::Api::BaseController
          include ::Modules::RequiresModule
          include ::Idempotency::Idempotent
          include ::Appointments::RequestParams
          include ::Appointments::PublicCompany
          include ::Appointments::ManageLinkPrincipal

          skip_authentication!
          skip_authorization!(reason: "enlace firmado de una sola cita: el principal es el enlace y solo mueve esa cita a un hueco libre", only: :create)
          requires_module :appointments
          public_company doors: :booking, writable: true
          manage_link
          idempotent :create, required: true
          public_visible_errors %i[starts_at in_the_past], %i[starts_at not_on_minute], on: [ ::Appointments::Availability::InvalidRequest, ::Appointments::InvalidBooking ]
          # The panel may say the person is busy in another company of the group; the customer only learns the slot is gone.
          rescue_from(::Appointments::PersonUnavailable) { render_problem(::Appointments::SlotUnavailable.new) }

          def create
            values = reschedule_params
            company = Current.context.company
            appointment = ::Appointments::Appointment.find(manage_link.appointment_id)
            branch = ::Tenancy::Directory.branch!(appointment.branch_id, company_id: company.id)
            raise ::Appointments::PublicAvailability::Closed unless ::Appointments::PublicAvailability::Gate.branch_open?(company, branch)

            result = ::Appointments::SelfService.reschedule(token: manage_link, now: Time.current, **values)
            render_managed(::Appointments::ManageLink.resolve(company:, token: result.token), status: :created, manage_token: result.token)
          end

          private

          def reschedule_params
            values = manage_body(%w[starts_at professional_id])
            %i[starts_at professional_id].each { |name| raise ActionController::ParameterMissing, name if values[name].blank? }
            { starts_at: instant(values[:starts_at], :starts_at), professional_id: uuid(values[:professional_id], :professional_id) }
          end
        end
      end
    end
  end
end
