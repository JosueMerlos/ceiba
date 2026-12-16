# public_tokens: the signed links a customer uses to manage ONE appointment without logging in. Only the SHA-256 of the
# token is kept here; the clear value travels in the message or the booking response (stored only encrypted, in the
# idempotent replay of that response and in a pending delivery). A row
# stops working when used, revoked or expired; whether the appointment can still be managed is decided when it is read.
# `origin` says how the holder got it: from a message sent to the customer's own channel, or from the booking response
# (which only proves knowing a phone). Tenant table.
class CreatePublicTokens < ActiveRecord::Migration[8.1]
  def change
    create_tenant_table :public_tokens do |t|
      t.tenant_reference :company, index: false
      t.uuid :appointment_id, null: false
      t.string :token_digest, null: false
      t.string :purpose, null: false
      t.string :origin, null: false
      t.datetime :expires_at, null: false
      t.datetime :used_at
      t.datetime :revoked_at
      t.timestamps

      t.foreign_key :appointments, column: %i[organization_id company_id appointment_id], primary_key: %i[organization_id company_id id],
        name: "fk_public_tokens_appointment", on_delete: :cascade

      t.check_constraint "purpose = 'manage_appointment'", name: "chk_public_tokens_purpose"
      t.check_constraint "origin = 'message' OR origin = 'booking'", name: "chk_public_tokens_origin"
      t.check_constraint "length(token_digest) = 64", name: "chk_public_tokens_token_digest_length"

      # The digest is looked up from a URL, before anything else is known about the row.
      t.index :token_digest, unique: true, name: "uq_public_tokens_token_digest"
      # Also serves the appointment side of the composite FK.
      t.index %i[organization_id company_id appointment_id], name: "idx_public_tokens_appointment"
    end
  end
end
