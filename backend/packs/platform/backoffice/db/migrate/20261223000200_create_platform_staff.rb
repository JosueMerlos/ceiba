# Platform operators, their sessions and their backup codes. GLOBAL tables: an operator belongs to no organization.
class CreatePlatformStaff < ActiveRecord::Migration[8.1]
  def change
    create_table :platform_staff, id: :uuid do |t|
      t.citext :email, null: false
      t.string :full_name, null: false
      t.string :password_digest, null: false
      # Encrypted by the model. With totp_enabled_at NULL the enrollment started and was not confirmed.
      t.text :totp_secret
      t.datetime :totp_enabled_at
      t.bigint :totp_last_step
      t.boolean :active, null: false, default: true
      t.timestamps

      t.index :email, unique: true, name: "idx_platform_staff_email"
    end

    create_table :platform_sessions, id: :uuid do |t|
      t.references :staff, type: :uuid, null: false, foreign_key: { to_table: :platform_staff }, index: { name: "idx_platform_sessions_staff" }
      t.string :token_digest, null: false
      # NULL: pending the second factor.
      t.datetime :mfa_verified_at
      t.inet :ip
      t.string :user_agent
      t.datetime :last_seen_at, null: false
      t.datetime :expires_at, null: false
      t.datetime :revoked_at
      t.timestamps

      t.index :token_digest, unique: true, name: "idx_platform_sessions_token_digest"
    end

    create_table :platform_backup_codes, id: :uuid do |t|
      t.references :staff, type: :uuid, null: false, foreign_key: { to_table: :platform_staff }, index: false
      t.string :code_digest, null: false
      t.datetime :used_at
      t.timestamps

      t.index %i[staff_id code_digest], unique: true, name: "idx_platform_backup_codes_staff_digest"
    end
  end
end
