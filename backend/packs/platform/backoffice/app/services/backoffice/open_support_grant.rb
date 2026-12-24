module Backoffice
  # Opens read-only access for the operator. The grant and its audit record commit together.
  module OpenSupportGrant
    module_function

    def call(staff_id:, organization_id:, reason:, duration_minutes:)
      organization = Tenancy::Directory.organization!(organization_id)
      raise SupportOrganizationSuspended if organization.suspended?

      now = Time.current
      grant = AccessGrant.new(staff_id:, organization_id: organization.id, reason: reason.to_s.strip, duration_minutes:, created_at: now)
      grant.expires_at = now + grant.duration_minutes.to_i.minutes
      AccessGrant.transaction do
        grant.save!(context: :opening)
        Audit.record_platform(action: "support.grant_created", staff_id:, organization_id: organization.id, grant_id: grant.id,
                              metadata: { duration_minutes:, reason: grant.reason })
      end
      grant
    end
  end
end
