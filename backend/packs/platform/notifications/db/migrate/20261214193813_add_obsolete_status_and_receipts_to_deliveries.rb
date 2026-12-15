# A delivery whose subject is no longer valid when it is sent (the appointment was cancelled, moved or has started) ends
# `skipped_obsolete` instead of being sent. WhatsApp reports when the message reached the phone and when it was read.
# The constraint is replaced unvalidated and validated in the same migration outside a DDL transaction
# (strong_migrations); every existing row already satisfies the wider list.
class AddObsoleteStatusAndReceiptsToDeliveries < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  STATUSES = %w[pending sent failed skipped_no_consent skipped_no_address].freeze

  def up
    add_column :deliveries, :delivered_at, :datetime
    add_column :deliveries, :read_at, :datetime
    replace_status_constraint(STATUSES + %w[skipped_obsolete])
  end

  def down
    replace_status_constraint(STATUSES)
    remove_column :deliveries, :read_at
    remove_column :deliveries, :delivered_at
  end

  private

  def replace_status_constraint(statuses)
    remove_check_constraint :deliveries, name: "chk_deliveries_status"
    add_check_constraint :deliveries, statuses.map { "status = '#{it}'" }.join(" OR "), name: "chk_deliveries_status", validate: false
    validate_check_constraint :deliveries, name: "chk_deliveries_status"
  end
end
