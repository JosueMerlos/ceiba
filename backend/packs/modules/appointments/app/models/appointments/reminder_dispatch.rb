module Appointments
  # A notice already requested for an appointment: its booking `confirmation` or a reminder kind ("24h", "2h"). Never
  # updated nor deleted by the application; the unique (appointment, kind) is the duplicate barrier. TENANT table.
  class ReminderDispatch < ApplicationRecord
    CONFIRMATION = "confirmation".freeze

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    def self.key_for(appointment_id, kind) = "appointment:#{appointment_id}:#{kind}"

    # A reminder setting's kind as stored: prefixed, so a setting can never collide with "confirmation".
    def self.reminder_kind(setting_kind) = "reminder:#{setting_kind}"

    # The confirmation dispatch of an appointment; `email_given` says the visitor typed the customer's email.
    def self.record_confirmation!(appointment, email_given: false)
      create!(company_id: appointment.company_id, appointment_id: appointment.id, kind: CONFIRMATION,
              idempotency_key: key_for(appointment.id, CONFIRMATION), email_given:)
    end
  end
end
