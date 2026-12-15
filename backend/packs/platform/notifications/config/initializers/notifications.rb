# Idempotent registrations (by key), so every development reload can run them again.
Rails.application.config.to_prepare do
  Notifications::Channels.register("whatsapp", "Notifications::WhatsappChannel")
  Notifications::Channels.register("email", "Notifications::EmailChannel")
  Notifications::ProvisioningHook.register
  Notifications::ArchiveHook.register
  Customers::Importer.record_consent_with(Notifications::ImportConsent)
  Events.subscribe("platform.notification_requested.v1", as: "notifications.send", queue: "notifications",
                   handler: ->(event) { Notifications::SendDelivery.call(event) },
                   on_exhausted: ->(event) { Notifications::ExhaustedDelivery.call(event) })
end
