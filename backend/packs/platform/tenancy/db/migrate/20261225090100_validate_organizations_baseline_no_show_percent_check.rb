class ValidateOrganizationsBaselineNoShowPercentCheck < ActiveRecord::Migration[8.1]
  def change
    validate_check_constraint :organizations, name: "chk_organizations_baseline_no_show_percent"
  end
end
