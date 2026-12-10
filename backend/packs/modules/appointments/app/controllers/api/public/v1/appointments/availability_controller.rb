module Api
  module Public
    module V1
      module Appointments
        # Free slots for anyone, with no session: the booking page asks it by the company's slug. Inside this namespace
        # `Appointments` is Api::Public::V1::Appointments: the pack's own constants are always written `::Appointments`.
        #
        # Nothing here reveals what is closed. An unknown slug, the module off, booking disabled, another company's branch,
        # an inactive service or a professional that does not apply all answer the same 404; only a bad date range is a 422
        # (it says nothing about the company). Order: the company is opened from the slug and the module gate runs (both
        # before anything else), then the company's doors (PublicAvailability::Gate.open_company!, still before the query: a
        # malformed one must not tell a closed company from a missing one), the shape of the query, the branch's doors
        # (Gate.open!) and the use case.
        class AvailabilityController < ::Api::BaseController
          include ::Modules::RequiresModule
          include ::Appointments::AvailabilityQuery
          include ::Appointments::PublicCompany

          skip_authentication!
          skip_authorization!(reason: "endpoint anónimo: no hay principal; solo expone huecos libres, sin datos personales, de una empresa con la reserva pública activa", only: :show)
          requires_module :appointments
          public_company doors: :booking
          # They describe the dates asked for, never the company's data.
          public_visible_errors %i[to invalid_range], %i[from too_early], on: [ ::Appointments::Availability::InvalidRequest ]

          def show
            query = public_query
            company = Current.context.company
            opening = ::Appointments::PublicAvailability::Gate.open!(company:, branch_id: query[:branch_id], service_ids: query[:service_ids],
                                                                     professional_id: query[:professional_id])
            render json: ::Appointments::PublicAvailability.call(company:, **opening.to_h, from_date: query[:from], to_date: query[:to])
          end

          private

          # The list is a shape the booking page controls, so a bad one is a 400, not a 404.
          def public_query
            query = availability_query(extra_uuids: %i[branch_id])
            bounded_distinct!(query[:service_ids], :service_ids, max: ::Appointments::Availability::MAX_SERVICES)
            query
          end
        end
      end
    end
  end
end
