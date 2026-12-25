# How often customers failed to show up before the business joined, as the business declared it. NULL means it did not say.
# The CHECK is added NOT VALID and validated in its own migration (strong_migrations); there is nothing to backfill.
class AddBaselineNoShowPercentToOrganizations < ActiveRecord::Migration[8.1]
  def change
    add_column :organizations, :baseline_no_show_percent, :integer, limit: 2
    add_check_constraint :organizations, "baseline_no_show_percent IS NULL OR (baseline_no_show_percent >= 0 AND baseline_no_show_percent <= 100)",
      name: "chk_organizations_baseline_no_show_percent", validate: false
  end
end
