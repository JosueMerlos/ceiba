module Appointments
  module Staff
    # "Deleting" a professional: it is archived, never destroyed, so history keeps referencing it (with its assignments
    # and services). Not while they have appointments still to happen, in any branch (HasUpcomingAppointments). Idempotent:
    # archiving an archived professional changes nothing and audits nothing.
    module ArchiveProfessional
      module_function

      def call(professional:)
        # The person lock reads `user_id` at each call: the re-read may link a user.
        Staff.archive!(professional, appointments: Appointment.where(professional_id: professional.id), action: "professional.archived") do
          BookingLocks.person(professional)
        end
      end
    end
  end
end
