require "rails_helper"

# Real races: two requests of the same operator, each in its own thread, connection and committed transaction, released
# together by a barrier. One code must open exactly one session.
RSpec.describe Backoffice::VerifyMfa do # rubocop:disable RSpec/SpecFilePathFormat
  describe "con dos verificaciones simultáneas" do
    self.use_transactional_tests = false

    let!(:staff) { create(:platform_staff, :enrolled) }
    let(:totp_code) { ROTP::TOTP.new(staff.totp_secret).at(Time.current) }
    let(:backup_code) { "abcd1234ef" }

    before { Backoffice::BackupCode.create!(staff:, code_digest: Identity::BackupCodes.digest(backup_code)) }

    after do
      # The audit trail is append-only for the application: only the owner may clean what a committed spec leaves.
      OwnerConnection.with do |owner|
        owner.transaction do
          owner.execute("ALTER TABLE platform_audit_events DISABLE TRIGGER USER")
          owner.execute("DELETE FROM platform_audit_events WHERE staff_id = #{owner.quote(staff.id)}")
          owner.execute("ALTER TABLE platform_audit_events ENABLE TRIGGER USER")
        end
      end
      Backoffice::Session.where(staff_id: staff.id).delete_all
      Backoffice::BackupCode.where(staff_id: staff.id).delete_all
      Backoffice::Staff.where(id: staff.id).delete_all
    end

    def race(attempts)
      barrier = Concurrent::CyclicBarrier.new(attempts.size)
      attempts.map do |pending, codes|
        Thread.new do
          ApplicationRecord.connection_pool.with_connection do
            record = Backoffice::Session.find(pending.id)
            raise "barrier timeout" unless barrier.wait(30)

            described_class.call(pending: record, totp_code: nil, backup_code: nil, ip: "203.0.113.1", user_agent: "spec", **codes)
            :opened
          rescue StandardError => error
            error.class
          end
        end
      end.map(&:value)
    end

    def pending = Backoffice::Session.issue_pending!(staff:)

    def full_sessions = Backoffice::Session.where(staff_id: staff.id).where.not(mfa_verified_at: nil).count

    # Runs the block on its own connection and returns :done, or the class of what it raised.
    def in_thread
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          yield
          :done
        rescue StandardError => error
          error.class
        end
      end
    end

    # Holds the operator's row, as the second factor does, and only then revokes the pending session.
    def verification_holding_the_operator(session_id, locked)
      in_thread do
        Backoffice::Session.transaction do
          Backoffice::Staff.find(staff.id).lock!
          locked << true
          sleep 1 # lets the sign-in reach whatever it blocks on
          Backoffice::Session.find(session_id).revoke!
        end
      end
    end

    it "un ingreso nuevo del mismo navegador mientras se verifica el código no se interbloquea" do
      shared = pending
      locked = Queue.new
      verification = verification_holding_the_operator(shared.id, locked)
      locked.pop

      login = in_thread do
        Backoffice::Authenticate.call(email: staff.email, password: StaffAuthenticationHelpers::PASSWORD,
          previous_token: shared.token, ip: "203.0.113.1", user_agent: "spec")
      end

      expect([ verification.value, login.value ]).to eq([ :done, :done ])
    end

    it "el mismo TOTP desde dos sesiones pendientes abre una sola sesión" do
      results = race([ [ pending, { totp_code: } ], [ pending, { totp_code: } ] ])

      expect(results).to contain_exactly(:opened, Backoffice::MfaCodeInvalid)
      expect(full_sessions).to eq(1)
    end

    it "el mismo código de respaldo desde dos sesiones pendientes abre una sola sesión" do
      results = race([ [ pending, { backup_code: } ], [ pending, { backup_code: } ] ])

      expect(results).to contain_exactly(:opened, Backoffice::MfaCodeInvalid)
      expect(full_sessions).to eq(1)
    end

    it "una misma sesión pendiente con TOTP y código de respaldo a la vez abre una sola sesión" do
      shared = pending

      results = race([ [ shared, { totp_code: } ], [ shared, { backup_code: } ] ])

      expect(results).to contain_exactly(:opened, Backoffice::PendingSessionSpent)
      expect(full_sessions).to eq(1)
    end
  end
end
