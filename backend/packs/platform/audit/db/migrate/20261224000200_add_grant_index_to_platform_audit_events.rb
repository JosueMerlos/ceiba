# Support reads are counted per grant.
class AddGrantIndexToPlatformAuditEvents < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  def change
    add_index :platform_audit_events, %i[grant_id created_at], name: "idx_platform_audit_events_grant", algorithm: :concurrently
  end
end
