module Api
  module Public
    module V1
      module Appointments
        # What the customer changes from the signed link that does not need public booking open: cancel their appointment
        # (within the company's window) and withdraw or grant again each reminder channel. Writable, always with an
        # Idempotency-Key scoped to the link. Inside this namespace `Appointments` is Api::Public::V1::Appointments.
        class ManagedAppointmentActionsController < ::Api::BaseController
          include ::Modules::RequiresModule
          include ::Idempotency::Idempotent
          include ::Appointments::RequestParams
          include ::Appointments::PublicCompany
          include ::Appointments::ManageLinkPrincipal

          EVIDENCE_USER_AGENT_BYTES = 512

          skip_authentication!
          skip_authorization!(reason: "enlace firmado de una sola cita: el principal es el enlace y solo cambia esa cita o los recordatorios de su cliente", only: %i[cancel enable_reminder disable_reminder])
          requires_module :appointments
          public_company doors: :active, writable: true
          manage_link
          idempotent :cancel, :enable_reminder, :disable_reminder, required: true

          def cancel
            manage_body
            ::Appointments::SelfService.cancel(token: manage_link, now: Time.current)
            render_managed(manage_link)
          end

          def enable_reminder = set_reminder(true)

          def disable_reminder = set_reminder(false)

          private

          def set_reminder(enabled)
            manage_body
            ::Appointments::SelfService.set_reminder(token: manage_link, channel: params[:channel], enabled:, now: Time.current,
                                                     evidence: { ip: request.remote_ip, user_agent: evidence_user_agent }.compact)
            render json: { data: ::Appointments::ManagedView.call(link: manage_link, now: Time.current).reminders.to_h }
          end

          # Cleaned like the booking's: the consent evidence is kept for years and must not choke on a hostile header.
          def evidence_user_agent
            request.user_agent.to_s.dup.force_encoding(Encoding::UTF_8).scrub("").delete("\u0000")
                   .truncate_bytes(EVIDENCE_USER_AGENT_BYTES, omission: "").presence
          end
        end
      end
    end
  end
end
