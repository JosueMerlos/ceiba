# reminder_dispatches: one row per notice requested for an appointment (its booking confirmation, each reminder kind of
# the company's settings, stored as "reminder:<kind>" so a setting can never collide with "confirmation"). The unique (appointment, kind) is what keeps two overlapping scanners, or a redelivered event,
# from asking twice; the idempotency key is the one handed to Notifications.deliver, unique per company so the send guard
# can find the appointment back from a delivery. `email_given` records whether the public visitor typed the customer's
# email, which decides if the confirmation may use it. Tenant table.
class CreateReminderDispatches < ActiveRecord::Migration[8.1]
  def change
    create_tenant_table :reminder_dispatches do |t|
      t.tenant_reference :company, index: false
      t.uuid :appointment_id, null: false
      t.string :kind, null: false
      t.string :idempotency_key, null: false
      t.boolean :email_given, null: false, default: false
      t.datetime :created_at, null: false

      t.foreign_key :appointments, column: %i[organization_id company_id appointment_id], primary_key: %i[organization_id company_id id],
        name: "fk_reminder_dispatches_appointment", on_delete: :cascade

      t.check_constraint "length(kind) BETWEEN 1 AND 40", name: "chk_reminder_dispatches_kind_length"
      t.check_constraint "length(idempotency_key) BETWEEN 1 AND 200", name: "chk_reminder_dispatches_idempotency_key_length"

      # Also serves the appointment side of the composite FK.
      t.index %i[organization_id company_id appointment_id kind], unique: true, name: "uq_reminder_dispatches_appointment_kind"
      t.index %i[organization_id company_id idempotency_key], unique: true, name: "uq_reminder_dispatches_idempotency_key"
    end
  end
end
