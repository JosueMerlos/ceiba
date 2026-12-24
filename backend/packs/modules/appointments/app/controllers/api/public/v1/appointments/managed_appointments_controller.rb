module Api
  module Public
    module V1
      module Appointments
        # The customer's own appointment, by its signed link, with no session. Read-only: looking does not use the link up. Only
        # an active company is required (like the booking page), so a customer can still see their appointment when public
        # booking is off. Inside this namespace `Appointments` is Api::Public::V1::Appointments: the pack's own constants are
        # always written `::Appointments`.
        class ManagedAppointmentsController < ::Api::BaseController
          include ::Modules::RequiresModule
          include ::Appointments::RequestParams
          include ::Appointments::PublicCompany
          include ::Appointments::ManageLinkPrincipal

          skip_authentication!
          skip_authorization!(reason: "enlace firmado de una sola cita: el principal es el enlace y solo ve esa cita, sin más datos del cliente que una pista enmascarada", only: :show)
          requires_module :appointments
          public_company doors: :active, allow_suspended: true
          manage_link

          def show = render_managed(usable_manage_link!)
        end
      end
    end
  end
end
