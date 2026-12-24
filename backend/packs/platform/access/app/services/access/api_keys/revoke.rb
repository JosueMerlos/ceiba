module Access
  module ApiKeys
    module Revoke
      module_function

      def call(actor:, id:)
        ApplicationRecord.transaction do
          Tenancy::LockOrganization.call(ActsAsTenant.current_tenant.id)
          key = ApiKey.active.find(id)
          key.update!(revoked_at: Time.current)
          Audit.record(action: "api_key.revoked", subject: key, before: key.audit_summary, actor:)
        end
      end
    end
  end
end
