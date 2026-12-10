# Idempotent registrations (by key), so every development reload can run them again.
Rails.application.config.to_prepare do
  Notifications::Channels.register("email", "Notifications::EmailChannel")
  Notifications::ProvisioningHook.register
  Notifications::ArchiveHook.register
  # The customers importer records a declared consent through this, by name: customers cannot depend on this pack.
  Rails.application.config.x.customers.import_consent_recorder = "Notifications::ImportConsent"
  Events.subscribe("platform.notification_requested.v1", as: "notifications.send", queue: "notifications",
                   handler: ->(event) { Notifications::SendDelivery.call(event) })
end
