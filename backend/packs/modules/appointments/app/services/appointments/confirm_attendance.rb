module Appointments
  # Subscriber of platform.notification_reply_received.v1: the customer pressed «Confirmo mi asistencia» on one of this
  # module's reminders. The reminder is recognized by its dispatch key; a still upcoming, not started appointment is
  # confirmed (unless staff already did) and the customer gets a thank-you on WhatsApp, once per appointment.
  module ConfirmAttendance
    REPLY = "confirm_attendance".freeze
    THANKS_TEMPLATE = "appointment_attendance_confirmed".freeze
    # Its delivery is the durable trace that the customer confirmed. Same placeholder in Ruby and in PostgreSQL's format().
    THANKS_KEY = "appointment:%s:attendance_thanks".freeze

    module_function

    def call(event)
      payload = event.payload
      return unless payload["reply"] == REPLY && payload["template_key"] == ScheduleReminders::TEMPLATE

      appointment = reminded_appointment(payload)
      return unless appointment && appointment.upcoming_at?(Time.current)

      confirm(appointment)
      Notifications.deliver(template: THANKS_TEMPLATE, company: Tenancy::Directory.company!(appointment.company_id), customer: appointment.customer_id,
                            purpose: ScheduleReminders::PURPOSE, idempotency_key: format(THANKS_KEY, appointment.id),
                            data: MessageData.call(appointment:, kind: :reminder))
    end

    def reminded_appointment(payload)
      dispatch = ReminderDispatch.find_by(company_id: payload["company_id"], idempotency_key: payload["idempotency_key"])
      dispatch && Appointment.find_by(company_id: dispatch.company_id, id: dispatch.appointment_id)
    end

    def confirm(appointment)
      Transition.call(appointment:, action: :confirm, actor: nil) if appointment.status == "scheduled"
    end
    private_class_method :reminded_appointment, :confirm
  end
end
