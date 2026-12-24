module Audit
  # Tenancy::ChangeOrganizationStatus.after_change hook: audits the suspension or reactivation inside its transaction and
  # the organization's context. Actor: Current.principal or the system.
  module StatusChangeHook
    KEY = :audit_organization_status
    ACTIONS = { "suspended" => "organization.suspended", "active" => "organization.reactivated" }.freeze

    module_function

    def call(change)
      Audit.record(
        action: ACTIONS.fetch(change.to), subject: change.organization,
        before: { "status" => change.from }, after: { "status" => change.to }, metadata: { reason: change.reason }.compact
      )
    end

    def register = Tenancy::ChangeOrganizationStatus.after_change(self, key: KEY)
  end
end
