module Api
  module Public
    module V1
      module Appointments
        # The booking page of a company for anyone, with no session (see ::Appointments::PublicBookingPage). Inside this namespace
        # `Appointments` is Api::Public::V1::Appointments: the pack's own constants are always written `::Appointments`.
        #
        # Unlike availability and booking it does NOT close when public booking is off: the page then shows how to call the
        # business. An unknown slug, a suspended organization, an inactive company and the module off are the same 404.
        # The ETag is a digest of the body, so any change (a professional unassigned, hours replaced, a setting) shows up
        # without tracking every table it reads; it always revalidates.
        class BookingPagesController < ::Api::BaseController
          include ::Modules::RequiresModule
          include ::Appointments::PublicCompany

          skip_authentication!
          skip_authorization!(reason: "endpoint anónimo: no hay principal; expone la empresa, su marca, sucursales, servicios y profesionales reservables, sin datos de clientes ni contactos de profesionales", only: :show)
          requires_module :appointments
          before_action { raise ::Appointments::PublicAvailability::Closed unless Current.context.company.active? }
          public_company

          def show
            body = { data: ::Appointments::PublicBookingPage.call(company: Current.context.company) }
            expires_now
            return unless stale?(etag: Digest::SHA256.hexdigest(body.to_json), public: true)

            render json: body
          end
        end
      end
    end
  end
end
