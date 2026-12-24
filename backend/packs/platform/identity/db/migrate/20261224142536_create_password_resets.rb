# Links to set a new password. Only the digest of each token is kept.
class CreatePasswordResets < ActiveRecord::Migration[8.1]
  def change
    create_table :password_resets, id: :uuid do |t|
      t.uuid :user_id, null: false
      t.string :token_digest, null: false
      t.datetime :expires_at, null: false
      t.datetime :used_at
      t.timestamps
      t.foreign_key :users, column: :user_id, name: "fk_password_resets_user"
      t.index :token_digest, unique: true
      t.index %i[user_id created_at]
    end
  end
end
