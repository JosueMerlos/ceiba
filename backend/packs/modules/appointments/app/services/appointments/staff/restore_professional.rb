module Appointments
  module Staff
    # Brings an archived professional back, with the same id, assignments and services. `active` (a pause) is independent and is
    # not touched. Idempotent: restoring a current professional changes nothing and audits nothing.
    module RestoreProfessional
      module_function

      def call(professional:) = Staff.restore!(professional, action: "professional.restored")
    end
  end
end
