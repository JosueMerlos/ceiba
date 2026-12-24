# For specs without transactional tests: removes what signing in commits, children first.
module CommittedIdentityCleanup
  TABLES = %w[user_backup_codes user_totp_credentials password_resets pending_sign_ins sessions sign_in_lockouts users].freeze

  # What signing in can leave behind for these users, before the spec deletes them.
  def delete_second_factor_rows(user_ids)
    %w[user_backup_codes user_totp_credentials pending_sign_ins].each do |table|
      ApplicationRecord.connection.delete(ApplicationRecord.sanitize_sql([ "DELETE FROM #{table} WHERE user_id IN (?)", Array(user_ids) ]))
    end
  end

  def delete_committed_identity_rows
    OwnerConnection.with do |owner|
      owner.transaction do
        owner.execute("ALTER TABLE auth_audit_events DISABLE TRIGGER USER")
        [ "auth_audit_events", *TABLES ].each { owner.execute("DELETE FROM #{it}") }
        owner.execute("ALTER TABLE auth_audit_events ENABLE TRIGGER USER")
      end
    end
  end
end

RSpec.configure { |config| config.include CommittedIdentityCleanup }
