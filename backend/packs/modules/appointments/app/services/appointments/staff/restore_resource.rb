module Appointments
  module Staff
    # Brings an archived resource back to its branch, with the same id, hours and absences. `active` (a pause) is independent and
    # is not touched. Idempotent: restoring a current resource changes nothing and audits nothing.
    module RestoreResource
      module_function

      def call(resource:) = Staff.restore!(resource, action: "resource.restored", metadata: { branch_id: resource.branch_id })
    end
  end
end
