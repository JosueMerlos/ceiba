# Two GLOBAL tables (no tenant_isolation policy) for the WhatsApp webhook, which arrives with no tenant on a number shared
# by every company:
#
# - whatsapp_message_routes: which organization, company and delivery sent each WhatsApp message, so a status or a reply
#   can be routed to its tenant. The recipient is kept only as a keyed HMAC digest (never the phone). It carries
#   organization_id but is NOT a tenant table: it is read before any tenant is known; it is exempt, with this reason, in
#   the tenant-table guard and the tenant isolation suite. Purged after 60 days.
# - whatsapp_inbound_events: each signed webhook event as received, its content encrypted (phone and text), deduplicated
#   by event_key (the message id, or "<message id>:<status>" for a status: Meta repeats the id across sent/delivered/read).
#   The content is cleared once processed; rows are purged after 30 days.
class CreateWhatsappMessageRoutesAndInboundEvents < ActiveRecord::Migration[8.1]
  def change
    create_table :whatsapp_message_routes, id: :uuid do |t|
      t.string :provider_message_id, null: false
      t.uuid :organization_id, null: false
      t.uuid :company_id, null: false
      t.uuid :delivery_id, null: false
      t.string :recipient_digest, null: false
      t.datetime :sent_at, null: false

      t.index :provider_message_id, unique: true, name: "uq_whatsapp_message_routes_provider_message_id"
      t.index %i[recipient_digest sent_at], name: "idx_whatsapp_message_routes_recipient"
      t.index :sent_at, name: "idx_whatsapp_message_routes_sent_at"
      t.check_constraint "length(provider_message_id) BETWEEN 1 AND 255", name: "chk_whatsapp_message_routes_provider_message_id"
      t.check_constraint "length(recipient_digest) = 64", name: "chk_whatsapp_message_routes_recipient_digest"
      t.foreign_key :organizations, on_delete: :cascade, name: "fk_whatsapp_message_routes_organization"
    end

    create_table :whatsapp_inbound_events, id: :uuid do |t|
      t.string :event_key, null: false
      t.string :kind, null: false
      t.text :payload
      t.datetime :received_at, null: false
      t.datetime :processed_at

      t.index :event_key, unique: true, name: "uq_whatsapp_inbound_events_event_key"
      t.index :received_at, name: "idx_whatsapp_inbound_events_received_at"
      t.check_constraint "kind = 'message' OR kind = 'status'", name: "chk_whatsapp_inbound_events_kind"
      t.check_constraint "length(event_key) BETWEEN 1 AND 300", name: "chk_whatsapp_inbound_events_event_key"
    end
  end
end
