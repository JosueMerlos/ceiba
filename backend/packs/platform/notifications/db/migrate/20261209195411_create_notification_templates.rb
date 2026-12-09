# notification_templates: a company's editable copy of a message per key and channel. `content` holds the channel's texts
# with {{placeholders}}; a company without a row uses the platform default kept in code.
class CreateNotificationTemplates < ActiveRecord::Migration[8.1]
  def change
    create_tenant_table :notification_templates do |t|
      t.tenant_reference :company, index: false
      t.string :key, null: false
      t.string :channel, null: false
      t.jsonb :content, null: false, default: {}
      t.timestamps

      t.check_constraint "channel = 'email' OR channel = 'whatsapp'", name: "chk_notification_templates_channel"
      t.check_constraint "length(btrim(key)) > 0", name: "chk_notification_templates_key_present"

      t.index %i[organization_id company_id key channel], unique: true, name: "uq_notification_templates_company_key_channel"
    end
  end
end
