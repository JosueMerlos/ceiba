# platform_audit_events: what the platform staff did. GLOBAL table: the operator belongs to no organization, and
# organization_id (when present) says which organization was acted on, not who owns the row. So no tenant_isolation
# policy. Same append-only trigger as the other audit tables. `staff_id` and `grant_id` have no FK on purpose: the
# evidence must neither block nor depend on the life of the account, and a failed login may have no account.
class CreatePlatformAuditEvents < ActiveRecord::Migration[8.1]
  def up
    create_table :platform_audit_events, id: :uuid do |t|
      t.uuid :staff_id
      t.uuid :organization_id
      t.uuid :grant_id
      t.string :action, null: false
      t.jsonb :metadata, null: false, default: {}
      t.inet :ip
      t.string :user_agent
      t.string :request_id
      t.datetime :created_at, null: false

      t.index %i[staff_id created_at], name: "idx_platform_audit_events_staff"
      t.index %i[organization_id created_at], name: "idx_platform_audit_events_organization"
      t.index :created_at, name: "idx_platform_audit_events_created_at"
    end

    safety_assured do
      execute <<~SQL
        CREATE TRIGGER platform_audit_events_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON platform_audit_events
        FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_mutation()
      SQL
    end
  end

  def down
    drop_table :platform_audit_events
  end
end
