# Support access. GLOBAL tables: a grant belongs to an operator, and organization_id says which organization it opens,
# not who owns the row.
class CreatePlatformSupportTables < ActiveRecord::Migration[8.1]
  def change
    create_table :platform_access_grants, id: :uuid do |t|
      t.references :staff, type: :uuid, null: false, foreign_key: { to_table: :platform_staff }, index: false
      t.references :organization, type: :uuid, null: false, foreign_key: true, index: false
      t.string :reason, null: false
      t.datetime :expires_at, null: false
      t.datetime :revoked_at
      t.datetime :created_at, null: false

      t.index %i[staff_id organization_id expires_at], name: "idx_platform_access_grants_staff"
      t.index %i[organization_id created_at], name: "idx_platform_access_grants_organization"
      t.check_constraint "char_length(btrim(reason)) >= 20", name: "chk_platform_access_grants_reason"
    end

    # One row is first the single-use handoff code and, once redeemed, the support session.
    create_table :platform_support_sessions, id: :uuid do |t|
      t.references :grant, type: :uuid, null: false, foreign_key: { to_table: :platform_access_grants }, index: { name: "idx_platform_support_sessions_grant" }
      t.references :platform_session, type: :uuid, null: false, foreign_key: true, index: { name: "idx_platform_support_sessions_session" }
      t.string :code_digest, null: false
      t.datetime :code_expires_at, null: false
      t.datetime :redeemed_at
      t.string :token_digest
      t.datetime :revoked_at
      t.datetime :created_at, null: false

      t.index :code_digest, unique: true, name: "idx_platform_support_sessions_code"
      t.index :token_digest, unique: true, name: "idx_platform_support_sessions_token"
      t.check_constraint "(redeemed_at IS NULL) = (token_digest IS NULL)", name: "chk_platform_support_sessions_redeemed"
    end
  end
end
