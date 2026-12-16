module Api
  module Public
    module V1
      module Appointments
        # Free slots to move the appointment of a signed link: the same services at the same branch, with its professional or
        # anyone. Moving is booking again through the public channel, so public booking must be open (company and branch).
        # Inside this namespace `Appointments` is Api::Public::V1::Appointments.
        class ManagedAvailabilityController < ::Api::BaseController
          include ::Modules::RequiresModule
          include ::Appointments::RequestParams
          include ::Appointments::PublicCompany
          include ::Appointments::ManageLinkPrincipal

          QUERY_PARAMS = %w[professional_id from to].freeze

          skip_authentication!
          skip_authorization!(reason: "enlace firmado de una sola cita: solo expone huecos libres para los servicios y la sucursal de esa cita", only: :show)
          requires_module :appointments
          public_company doors: :booking
          manage_link
          public_visible_errors %i[to invalid_range], %i[from too_early], on: [ ::Appointments::Availability::InvalidRequest ]

          def show
            query = availability_query
            appointment = ::Appointments::Appointment.includes(:services_snapshot).find(usable_manage_link!.appointment_id)
            raise ::Appointments::ManageLink::Invalid unless [ :any, appointment.professional_id ].include?(query[:professional_id])

            company = Current.context.company
            opening = ::Appointments::PublicAvailability::Gate.open!(company:, branch_id: appointment.branch_id, service_ids: appointment.services_snapshot.map(&:service_id),
                                                                    professional_id: query[:professional_id])
            render json: ::Appointments::PublicAvailability.call(company:, **opening.to_h, from_date: query[:from], to_date: query[:to])
          end

          private

          def availability_query
            reject_repeated_query_params(QUERY_PARAMS)
            values = QUERY_PARAMS.index_with { required_query_param(it) }
            { professional_id: professional_param(values["professional_id"]), from: date(values["from"], :from), to: date(values["to"], :to) }
          end
        end
      end
    end
  end
end
