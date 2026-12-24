# invitations: an offer of one role at one scope to an email address, until it is accepted, revoked or expires. TENANT
# table. The scope columns mirror memberships (same CHECK and composite FKs) because accepting one creates exactly that
# membership.
#
# The state is derived, never stored. "Pending" for the partial unique index means neither accepted nor revoked, which
# includes expired ones: an index cannot depend on the clock.
#
# Only the SHA-256 of the token's random part is stored. invited_by is a user or a platform staff member, without a
# polymorphic FK.
class CreateInvitations < ActiveRecord::Migration[8.1]
  def change
    create_tenant_table :invitations do |t|
      t.string :email, null: false
      t.string :full_name, null: false
      t.uuid :role_id, null: false
      t.string :scope_level, null: false
      t.tenant_reference :company, null: true
      t.uuid :branch_id
      t.string :invited_by_type, null: false
      t.uuid :invited_by_id, null: false
      t.string :token_digest, null: false
      t.datetime :expires_at, null: false
      t.datetime :accepted_at
      t.uuid :accepted_user_id
      t.datetime :revoked_at
      t.string :privacy_notice_version
      t.datetime :privacy_accepted_at
      t.timestamps

      t.foreign_key :users, column: :accepted_user_id, name: "fk_invitations_accepted_user"
      t.foreign_key :roles, column: %i[role_id scope_level], primary_key: %i[id scope_level], name: "fk_invitations_role_scope"
      t.foreign_key :branches, column: %i[organization_id company_id branch_id], primary_key: %i[organization_id company_id id],
        name: "fk_invitations_branch"

      t.check_constraint <<~SQL.squish, name: "chk_invitations_scope"
        (scope_level = 'organization' AND company_id IS NULL AND branch_id IS NULL)
        OR (scope_level = 'company' AND company_id IS NOT NULL AND branch_id IS NULL)
        OR (scope_level = 'branch' AND company_id IS NOT NULL AND branch_id IS NOT NULL)
      SQL
      t.check_constraint "accepted_at IS NULL OR revoked_at IS NULL", name: "chk_invitations_single_outcome"
      t.check_constraint "invited_by_type = 'user' OR invited_by_type = 'platform_staff'", name: "chk_invitations_invited_by"

      t.index :token_digest, unique: true
      t.index %i[organization_id email], unique: true, where: "accepted_at IS NULL AND revoked_at IS NULL", name: "uq_invitations_pending_email"
    end
  end
end
