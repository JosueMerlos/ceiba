module Appointments
  module Staff
    # "Deleting" a resource: it is archived, never destroyed, so history keeps referencing it (with its hours and absences).
    # Not while it has appointments still to happen (HasUpcomingAppointments). Idempotent: archiving an archived resource
    # changes nothing and audits nothing.
    module ArchiveResource
      module_function

      def call(resource:)
        ApplicationRecord.transaction do
          # The booking's lock on the resource kind first, so a booking in flight finishes (and is counted) or sees the archive.
          # Then the row: the other order deadlocks with the booking's INSERT, which holds the row's key-share lock under that lock.
          lock_kind(resource)
          resource.lock!
          # The re-read may bring another kind (a different key); a lock already held is taken again at no cost.
          lock_kind(resource)
          archive(resource) unless resource.archived?
          resource
        end
      end

      def lock_kind(resource) = BookingLocks.resource_kind(organization_id: resource.organization_id, branch_id: resource.branch_id, kind: resource.kind)
      private_class_method :lock_kind

      def archive(resource)
        Staff.reject_upcoming!(Appointment.where(resource_id: resource.id))
        resource.archived_at = Time.current
        SaveAudited.call(resource, action: "resource.archived", fields: %w[archived_at], metadata: { branch_id: resource.branch_id })
      end
      private_class_method :archive
    end
  end
end
