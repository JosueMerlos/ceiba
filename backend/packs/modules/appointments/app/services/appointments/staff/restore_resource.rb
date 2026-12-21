module Appointments
  module Staff
    # Brings an archived resource back to its branch, with the same id, hours and absences. `active` (a pause) is independent and
    # is not touched. Idempotent: restoring a current resource changes nothing and audits nothing.
    module RestoreResource
      module_function

      def call(resource:)
        # The row is locked and re-read before deciding, so a concurrent archive and restore cannot both audit from a stale view.
        resource.lock!
        return resource unless resource.archived?

        resource.archived_at = nil
        SaveAudited.call(resource, action: "resource.restored", fields: %w[archived_at], metadata: { branch_id: resource.branch_id })
      end
    end
  end
end
