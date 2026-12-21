module Appointments
  module Staff
    # "Deleting" a professional: it is archived, never destroyed, so history keeps referencing it (with its assignments
    # and services). Not while they have appointments still to happen, in any branch (HasUpcomingAppointments). Idempotent:
    # archiving an archived professional changes nothing and audits nothing.
    module ArchiveProfessional
      module_function

      def call(professional:)
        ApplicationRecord.transaction do
          # The booking's person lock first, so a booking in flight finishes (and is counted) or sees the archive. Then the
          # row: the other order deadlocks with the booking's INSERT, which holds the row's key-share lock under that lock.
          BookingLocks.person(professional)
          professional.lock!
          # The re-read may link a user (a different key); a lock already held is taken again at no cost.
          BookingLocks.person(professional)
          archive(professional) unless professional.archived?
          professional
        end
      end

      def archive(professional)
        Staff.reject_upcoming!(Appointment.where(professional_id: professional.id))
        professional.archived_at = Time.current
        SaveAudited.call(professional, action: "professional.archived", fields: %w[archived_at])
      end
      private_class_method :archive
    end
  end
end
