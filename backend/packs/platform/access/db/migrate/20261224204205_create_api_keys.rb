# api_keys: credentials of the programs that integrate with an organization. TENANT table. The token is never stored:
# `token_digest` is its SHA-256 and `prefix` the few characters that tell one key from another. The digest is unique
# across organizations because a key is looked up before knowing whose it is.
class CreateApiKeys < ActiveRecord::Migration[8.1]
  def change
    create_tenant_table :api_keys do |t|
      t.string :name, null: false
      t.string :token_digest, null: false
      t.string :prefix, null: false
      t.text :scopes, array: true, null: false
      t.datetime :last_used_at
      t.datetime :expires_at
      t.datetime :revoked_at
      t.uuid :created_by_user_id, null: false
      t.timestamps

      t.foreign_key :users, column: :created_by_user_id, name: "fk_api_keys_created_by_user"
      t.check_constraint "cardinality(scopes) > 0", name: "chk_api_keys_scopes"
      t.index :token_digest, unique: true
    end
  end
end
