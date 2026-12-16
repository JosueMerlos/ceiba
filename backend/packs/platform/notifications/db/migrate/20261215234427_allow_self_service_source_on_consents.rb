# A customer grants a reminder channel again from the link of their own appointment: source `self_service`. The
# constraint is replaced unvalidated and validated separately (strong_migrations); every existing row already satisfies
# the wider list.
class AllowSelfServiceSourceOnConsents < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  SOURCES = %w[public_booking staff_entry import whatsapp_reply].freeze

  def up = replace_constraint(SOURCES + %w[self_service])

  def down = replace_constraint(SOURCES)

  private

  def replace_constraint(sources)
    remove_check_constraint :consents, name: "chk_consents_source"
    add_check_constraint :consents, sources.map { "source = '#{it}'" }.join(" OR "), name: "chk_consents_source", validate: false
    validate_check_constraint :consents, name: "chk_consents_source"
  end
end
