module Appointments
  # Send guard of the appointment notices (Notifications::SendGuards): right before a confirmation or a reminder goes to the
  # provider, the appointment must still be upcoming, not started, and booked after its customer's history restarted.
  # Re-read without a lock: holding the row through the provider call would block the panel's transitions; a cancel that
  # lands during the call is the at-least-once window the notifications pack accepts. A delivery this module did not
  # request (no dispatch for its key) is not ours to veto.
  module NotificationGuard
    TEMPLATES = %w[appointment_confirmation appointment_reminder].freeze

    module_function

    def register = TEMPLATES.each { Notifications::SendGuards.register(it, method(:call)) }

    def call(info)
      dispatch = ReminderDispatch.find_by(company_id: info.company_id, idempotency_key: info.idempotency_key)
      return true unless dispatch

      appointment = Appointment.find_by(company_id: info.company_id, id: dispatch.appointment_id)
      appointment.present? && current?(appointment)
    end

    def current?(appointment)
      return false unless Appointment::UPCOMING_STATUSES.include?(appointment.status) && appointment.starts_at > Time.current

      company = Tenancy::Directory.company!(appointment.company_id)
      since = Customers::Lookup.active_history_starts(ids: [ appointment.customer_id ], company:)[appointment.customer_id]
      !Appointment.before_history?(Appointment.booked_at_by_id([ appointment.id ])[appointment.id], since)
    end
    private_class_method :current?
  end
end
