module Appointments
  # A notice already requested for an appointment: its booking `confirmation` or a reminder kind ("24h", "2h"). Never
  # updated nor deleted by the application; the unique (appointment, kind) is the duplicate barrier. TENANT table.
  class ReminderDispatch < ApplicationRecord
    CONFIRMATION = "confirmation".freeze

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    def self.key_for(appointment_id, kind) = "appointment:#{appointment_id}:#{kind}"
  end
end
