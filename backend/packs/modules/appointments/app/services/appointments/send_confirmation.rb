module Appointments
  # Subscriber of appointments.appointment_booked.v1: a public booking always gets its confirmation (a transactional
  # notice, no consent needed), on WhatsApp and, only when the visitor typed the customer's email, on email too. The
  # confirmation dispatch is created by PublicBooking (which knows what was typed) or, for any other public booking,
  # here without email. Idempotent: the dispatch is unique per appointment and Notifications.deliver by key.
  module SendConfirmation
    SOURCE = "public_booking".freeze
    TEMPLATE = "appointment_confirmation".freeze

    module_function

    def call(event)
      return unless event.payload["source"] == SOURCE

      appointment = Appointment.find_by(id: event.payload["appointment_id"])
      return unless appointment

      dispatch = ReminderDispatch.find_by(appointment_id: appointment.id, kind: ReminderDispatch::CONFIRMATION) || record(appointment)
      Notifications.deliver(template: TEMPLATE, company: Tenancy::Directory.company!(appointment.company_id), customer: appointment.customer_id,
                            data: MessageData.call(appointment:, kind: :confirmation), purpose: TEMPLATE,
                            idempotency_key: dispatch.idempotency_key, channels: dispatch.email_given ? nil : %w[whatsapp])
    rescue Notifications::UnknownCustomer
      # Archived since booking: nobody to confirm to, and retrying will not change it.
      nil
    end

    # The dispatch PublicBooking creates in its transaction, or the one for a public booking made elsewhere.
    def record(appointment, email_given: false)
      ReminderDispatch.create!(company_id: appointment.company_id, appointment_id: appointment.id, kind: ReminderDispatch::CONFIRMATION,
                               idempotency_key: ReminderDispatch.key_for(appointment.id, ReminderDispatch::CONFIRMATION), email_given:)
    end
  end
end
