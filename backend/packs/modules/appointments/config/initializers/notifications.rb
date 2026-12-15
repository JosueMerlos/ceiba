# Idempotent registrations (by key), so every development reload can run them again.
Rails.application.config.to_prepare do
  Appointments::NotificationGuard.register
  Events.subscribe("appointments.appointment_booked.v1", as: "appointments.booking_confirmation", queue: "notifications",
                   handler: ->(event) { Appointments::SendConfirmation.call(event) })
  Events.subscribe("platform.notification_reply_received.v1", as: "appointments.attendance_confirmation", queue: "notifications",
                   handler: ->(event) { Appointments::ConfirmAttendance.call(event) })
end
