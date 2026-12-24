# Second factor of panel users. Global like `users` (a person has one, whatever organizations they belong to), and kept
# apart from it so that loading a user never loads the secret. `enabled_at` null means the enrollment is not finished.
class CreateUserTwoFactor < ActiveRecord::Migration[8.1]
  def change
    create_table :user_totp_credentials, id: :uuid, primary_key: :user_id, default: nil do |t|
      t.string :secret, null: false
      t.datetime :enabled_at
      # Last accepted TOTP step: it only grows, so a code cannot be replayed.
      t.bigint :last_step
      t.timestamps
      t.foreign_key :users, column: :user_id, name: "fk_user_totp_credentials_user"
    end

    create_table :user_backup_codes, id: :uuid do |t|
      t.uuid :user_id, null: false
      t.string :code_digest, null: false
      t.datetime :used_at
      t.timestamps
      t.foreign_key :users, column: :user_id, name: "fk_user_backup_codes_user"
      t.index %i[user_id code_digest], unique: true
    end
  end
end
