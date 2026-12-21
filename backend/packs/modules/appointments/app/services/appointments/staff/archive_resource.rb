module Appointments
  module Staff
    # "Deleting" a resource: it is archived, never destroyed, so history keeps referencing it (with its hours and absences).
    # Not while it has appointments still to happen (HasUpcomingAppointments). Idempotent: archiving an archived resource
    # changes nothing and audits nothing.
    module ArchiveResource
      module_function

      def call(resource:)
        # The lock is on the resource kind, read at each call: the re-read may bring another kind.
        Staff.archive!(resource, appointments: Appointment.where(resource_id: resource.id), action: "resource.archived",
                                 metadata: { branch_id: resource.branch_id }) do
          BookingLocks.resource_kind(organization_id: resource.organization_id, branch_id: resource.branch_id, kind: resource.kind)
        end
      end
    end
  end
end
