Rails.application.config.to_prepare do
  Api::SupportMode.authenticator = Backoffice::SupportAccess

  registry = Api::ErrorRegistry
  registry.register(Backoffice::SupportGrantExpired, status: :forbidden, code: "platform.support_grant_expired")
  registry.register(Backoffice::SupportReadOnly, status: :forbidden, code: "platform.support_read_only")
  registry.register(Backoffice::SupportOrganizationSuspended, status: :conflict, code: "platform.organization_suspended")
  registry.register(Backoffice::SupportFieldsInvalid, status: :unprocessable_content, code: "platform.support_fields_invalid")
end
