# Idempotent by key, so every development reload can register it again.
Rails.application.config.to_prepare do
  Audit::ProvisioningHook.register
  Audit::StatusChangeHook.register
  Audit::NoShowBaselineHook.register
end
