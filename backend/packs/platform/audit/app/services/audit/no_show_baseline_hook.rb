module Audit
  # Tenancy::ChangeNoShowBaseline.after_change hook: audits the change inside its transaction and the organization's context.
  module NoShowBaselineHook
    KEY = :audit_organization_no_show_baseline

    module_function

    def call(change)
      Audit.record(
        action: "organization.no_show_baseline_changed", subject: change.organization,
        before: { "baseline_no_show_percent" => change.from }, after: { "baseline_no_show_percent" => change.to }
      )
    end

    def register = Tenancy::ChangeNoShowBaseline.after_change(self, key: KEY)
  end
end
