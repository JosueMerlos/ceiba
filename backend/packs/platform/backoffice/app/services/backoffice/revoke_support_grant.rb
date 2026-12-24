module Backoffice
  # Ends a grant and the sessions opened with it. Repeating it changes nothing and records nothing.
  module RevokeSupportGrant
    module_function

    def call(grant:, by_staff_id:)
      AccessGrant.transaction do
        now = Time.current
        next unless AccessGrant.where(id: grant.id, revoked_at: nil).update_all(revoked_at: now) == 1

        SupportSession.where(grant_id: grant.id, revoked_at: nil).update_all(revoked_at: now)
        Audit.record_platform(action: "support.grant_revoked", staff_id: by_staff_id, organization_id: grant.organization_id, grant_id: grant.id)
      end
    end
  end
end
