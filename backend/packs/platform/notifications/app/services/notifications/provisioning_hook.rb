module Notifications
  # Tenancy::ProvisionOrganization.after_provision hook: gives the new company its own editable copy of every platform
  # template, in the provisioning transaction. Idempotent (an existing copy is kept). A company added later has no copies
  # and uses the platform defaults until it edits one.
  module ProvisioningHook
    KEY = :notifications_default_templates

    module_function

    def call(result)
      Templates.defaults.each do |key, channel, content|
        Template.find_or_create_by!(company_id: result.company.id, key:, channel:) { |template| template.content = content }
      end
    end

    def register = Tenancy::ProvisionOrganization.after_provision(self, key: KEY)
  end
end
