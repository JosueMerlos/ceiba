module Appointments
  # Fields match components.schemas.Appointment EXACTLY. Only the customer's id goes out, never their name or contact data (the agenda
  # listing adds the name, see AgendaAppointmentSerializer), and the encrypted notes stay out too.
  class AppointmentSerializer < CustomerlessAppointmentSerializer
    attributes :customer_id
  end
end
