# Anonymous routes of the public booking surface, named by the company's slug. Mounted by config/routes.rb with
# `draw(:appointments_public)` under /api/public/v1.
get "c/:slug/availability", to: "appointments/availability#show"
post "c/:slug/appointments", to: "appointments/appointments#create"
# The signed link of one appointment. The token is never logged: see Observability::SensitivePath.
scope "c/:slug/manage/:token", as: nil do
  get "", to: "appointments/managed_appointments#show"
  get "availability", to: "appointments/managed_availability#show"
  post "cancellation", to: "appointments/managed_appointment_actions#cancel"
  post "reschedule", to: "appointments/managed_reschedules#create"
  put "reminders/:channel", to: "appointments/managed_appointment_actions#enable_reminder", constraints: { channel: /whatsapp|email/ }
  delete "reminders/:channel", to: "appointments/managed_appointment_actions#disable_reminder", constraints: { channel: /whatsapp|email/ }
end
get "c/:slug", to: "appointments/booking_pages#show"
