require "rails_helper"

# Real race: two threads with committed transactions verify the same code.
RSpec.describe Identity::UserTwoFactor do # rubocop:disable RSpec/SpecFilePathFormat
  self.use_transactional_tests = false

  let!(:user) { create(:user) }

  after do
    ApplicationRecord.connection.delete("DELETE FROM user_backup_codes")
    ApplicationRecord.connection.delete("DELETE FROM user_totp_credentials")
    OwnerConnection.with { |owner| owner.transaction { owner.execute("ALTER TABLE auth_audit_events DISABLE TRIGGER USER"); owner.execute("DELETE FROM auth_audit_events"); owner.execute("ALTER TABLE auth_audit_events ENABLE TRIGGER USER") } }
    Identity::User.where(id: user.id).delete_all
  end

  it "dos verificaciones simultáneas del mismo código aceptan una sola" do
    secret = described_class.start(user_id: user.id, account: user.email).secret_key
    described_class.confirm(user_id: user.id, code: ROTP::TOTP.new(secret).at(Time.current - 30))
    code = ROTP::TOTP.new(secret).at(Time.current)
    barrier = Concurrent::CyclicBarrier.new(2)

    results = Array.new(2) do
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          raise "barrier timeout" unless barrier.wait(30)

          described_class.verify(user_id: user.id, code:)
        end
      end
    end.map(&:value)

    expect(results).to contain_exactly(true, false)
  end
end
