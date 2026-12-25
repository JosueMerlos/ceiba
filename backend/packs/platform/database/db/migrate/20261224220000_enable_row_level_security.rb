# From here PostgreSQL itself hides the rows of other organizations from the application role. The list is written out, not
# derived, so what this migration did stays the same whatever tables come later (create_tenant_table enables theirs).
#
# No FORCE: the owner stays exempt, which is what lets the cross_tenant_* functions read across organizations. Only schema
# tasks connect as the owner.
#
# Deploy order matters: code older than the cross_tenant_* functions reads zero rows, without any error, once this runs.
class EnableRowLevelSecurity < ActiveRecord::Migration[8.1]
  # Each ALTER TABLE takes a brief ACCESS EXCLUSIVE lock and releases it, instead of holding thirty at once. A run cut short
  # by lock_timeout can simply be repeated.
  disable_ddl_transaction!

  TABLES = %w[
    api_keys appointment_services appointments audit_events branch_module_settings branch_service_overrides branches companies
    company_modules consents customers deliveries idempotency_keys import_batches import_rows invitations memberships
    notification_templates outbox_events processed_events professional_branch_assignments professional_services professionals
    public_tokens reminder_dispatches resources service_resource_requirements services time_offs weekly_schedules
  ].freeze

  def up
    safety_assured { TABLES.each { |table| enable_tenant_rls(table) } }
  end

  def down
    safety_assured { TABLES.each { |table| disable_tenant_rls(table) } }
  end
end
