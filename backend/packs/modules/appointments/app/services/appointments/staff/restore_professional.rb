module Appointments
  module Staff
    # Brings an archived professional back, with the same id, assignments and services. `active` (a pause) is independent and is
    # not touched. Idempotent: restoring a current professional changes nothing and audits nothing.
    module RestoreProfessional
      module_function

      def call(professional:)
        # The row is locked and re-read before deciding, so a concurrent archive and restore cannot both audit from a stale view.
        professional.lock!
        return professional unless professional.archived?

        professional.archived_at = nil
        SaveAudited.call(professional, action: "professional.restored", fields: %w[archived_at])
      end
    end
  end
end
