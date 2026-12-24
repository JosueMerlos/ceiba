module Appointments
  module Summary
    # The one place that says which appointments a summary reads: the given branches of one company, by start instant.
    module Scope
      def self.appointments(company:, branch_ids:, range: nil)
        scope = Appointment.where(company_id: company.id, branch_id: branch_ids)
        range ? scope.where(starts_at: range) : scope
      end
    end
  end
end
