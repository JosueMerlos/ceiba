# deliveries: the delivery log, one row per request and channel. It never stores the address. `payload` (the caller's
# data, which may name the customer) is encrypted and lives only while the row is pending: it is cleared on sent/failed and
# never written on skipped rows. The idempotency key is unique per company and channel, so a retried request sends once.
class CreateDeliveries < ActiveRecord::Migration[8.1]
  def change
    create_tenant_table :deliveries do |t|
      t.tenant_reference :company, index: false
      t.uuid :customer_id, null: false
      t.string :template_key, null: false
      t.string :channel, null: false
      t.string :purpose, null: false
      t.string :status, null: false
      t.string :provider
      t.string :provider_message_id
      t.string :error_code
      t.string :idempotency_key, null: false
      t.text :payload
      t.datetime :sent_at
      t.timestamps

      t.foreign_key :customers, column: %i[organization_id company_id customer_id], primary_key: %i[organization_id company_id id],
        name: "fk_deliveries_customer"

      t.check_constraint "channel = 'email' OR channel = 'whatsapp'", name: "chk_deliveries_channel"
      t.check_constraint "purpose = 'appointment_reminders' OR purpose = 'appointment_confirmation'", name: "chk_deliveries_purpose"
      t.check_constraint "status = 'pending' OR status = 'sent' OR status = 'failed' OR status = 'skipped_no_consent' OR " \
                         "status = 'skipped_no_address'", name: "chk_deliveries_status"
      t.check_constraint "status = 'pending' OR payload IS NULL", name: "chk_deliveries_payload_only_pending"
      t.check_constraint "length(idempotency_key) BETWEEN 1 AND 200", name: "chk_deliveries_idempotency_key_length"

      t.index %i[organization_id company_id idempotency_key channel], unique: true, name: "uq_deliveries_idempotency"
      t.index %i[organization_id company_id customer_id created_at], name: "idx_deliveries_customer"
    end
  end
end
