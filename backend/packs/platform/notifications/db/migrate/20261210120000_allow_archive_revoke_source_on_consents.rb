# Archiving a customer withdraws their consents with revoke_source `archive`. The constraint is replaced unvalidated and
# validated separately (strong_migrations); every existing row already satisfies the wider list.
class AllowArchiveRevokeSourceOnConsents < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  SOURCES = %w[public_booking staff_entry import whatsapp_reply self_service].freeze

  def up = replace_constraint(SOURCES + %w[archive])

  def down = replace_constraint(SOURCES)

  private

  def replace_constraint(sources)
    remove_check_constraint :consents, name: "chk_consents_revoke_source"
    condition = "revoke_source IS NULL OR " + sources.map { "revoke_source = '#{it}'" }.join(" OR ")
    add_check_constraint :consents, condition, name: "chk_consents_revoke_source", validate: false
    validate_check_constraint :consents, name: "chk_consents_revoke_source"
  end
end
