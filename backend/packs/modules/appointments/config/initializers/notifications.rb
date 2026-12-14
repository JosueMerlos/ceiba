# Idempotent registrations (by key), so every development reload can run them again.
Rails.application.config.to_prepare do
  Appointments::NotificationGuard.register
end
