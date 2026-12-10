# consents: what a customer accepted to receive, per purpose and channel (Ley 787). Logically append-only: revoking fills
# revoked_at on the current row once, and granting again inserts a new row, so the rows ARE the evidence. The composite FK
# through (organization_id, company_id, customer_id) keeps a consent inside the customer's own company.
class CreateConsents < ActiveRecord::Migration[8.1]
  def change
    create_tenant_table :consents do |t|
      t.tenant_reference :company, index: false
      t.uuid :customer_id, null: false
      t.string :purpose, null: false
      t.string :channel, null: false
      t.string :source, null: false
      t.string :notice_version, null: false
      t.jsonb :evidence, null: false, default: {}
      t.datetime :granted_at, null: false
      t.datetime :revoked_at
      t.string :revoke_source
      t.jsonb :revoke_evidence
      t.timestamps

      t.foreign_key :customers, column: %i[organization_id company_id customer_id], primary_key: %i[organization_id company_id id],
        name: "fk_consents_customer"

      t.check_constraint "purpose = 'appointment_reminders'", name: "chk_consents_purpose"
      t.check_constraint "channel = 'email' OR channel = 'whatsapp'", name: "chk_consents_channel"
      t.check_constraint "source = 'public_booking' OR source = 'staff_entry' OR source = 'import' OR source = 'whatsapp_reply'",
        name: "chk_consents_source"
      t.check_constraint "revoke_source IS NULL OR revoke_source = 'public_booking' OR revoke_source = 'staff_entry' OR " \
                         "revoke_source = 'import' OR revoke_source = 'whatsapp_reply' OR revoke_source = 'self_service'",
        name: "chk_consents_revoke_source"
      t.check_constraint "(revoked_at IS NULL) = (revoke_source IS NULL)", name: "chk_consents_revoked_with_source"
      t.check_constraint "revoked_at IS NULL OR revoked_at >= granted_at", name: "chk_consents_revoked_after_granted"
      t.check_constraint "length(btrim(notice_version)) > 0", name: "chk_consents_notice_version_present"

      # At most one current consent per customer, purpose and channel; history rows are the revoked ones.
      t.index %i[organization_id customer_id purpose channel], unique: true, where: "revoked_at IS NULL", name: "uq_consents_current"
      t.index %i[organization_id company_id customer_id granted_at], name: "idx_consents_customer_history"
    end
  end
end
