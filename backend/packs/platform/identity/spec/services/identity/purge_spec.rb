require "rails_helper"

# Retention of the sign-in records: seven days after they stop being good for anything.
RSpec.describe Identity::Purge do
  let(:user) { create(:user) }
  let(:cutoff) { Time.current - 7.days }

  include ActiveSupport::Testing::TimeHelpers

  around { |example| freeze_time { example.run } }

  def lockout(digest, **attributes)
    Identity::SignInLockout.create!(email_digest: digest, **attributes)
  end

  def lockout_digests = Identity::SignInLockout.order(:email_digest).pluck(:email_digest)

  { "pending_sign_ins" => [ "Identity::PendingSignIn", :consumed_at ], "password_resets" => [ "Identity::PasswordReset", :used_at ] }
    .each do |table, (class_name, spent_column)|
    describe table do
      let(:model) { class_name.constantize }

      def issue(expires_at:, **attributes)
        model.issue!(user:).tap { |row| row.update_columns(expires_at:, **attributes) }
      end

      it "borra las vencidas hace más de 7 días, usadas o no" do
        issue(expires_at: cutoff - 1.second)
        issue(expires_at: cutoff - 1.second, spent_column => cutoff - 1.minute)

        expect { described_class.expired }.to change(model, :count).from(2).to(0)
      end

      it "conserva las vigentes y las que vencieron hace 7 días o menos" do
        kept = [ issue(expires_at: cutoff), issue(expires_at: cutoff + 1.second), issue(expires_at: 1.hour.from_now) ]

        described_class.expired

        expect(model.pluck(:id)).to match_array(kept.map(&:id))
      end
    end
  end

  describe "sign_in_lockouts" do
    it "borra cuando la última de sus fechas quedó atrás hace más de 7 días" do
      lockout("a-old", failures: 1, last_failure_at: cutoff - 1.second)
      lockout("b-edge", failures: 1, last_failure_at: cutoff)
      lockout("c-recent", failures: 1, last_failure_at: cutoff + 1.second)

      described_class.expired

      expect(lockout_digests).to eq(%w[b-edge c-recent])
    end

    it "conserva un bloqueo o una gracia en curso aunque el último fallo sea viejo" do
      lockout("locked", failures: 9, last_failure_at: 8.days.ago, locked_until: 1.hour.from_now)
      lockout("grace", failures: 0, last_failure_at: 8.days.ago, grace_until: 1.hour.from_now)

      described_class.expired

      expect(lockout_digests).to eq(%w[grace locked])
    end

    it "sin ninguna fecha decide updated_at" do
      lockout("old", updated_at: cutoff - 1.second)
      lockout("recent", updated_at: cutoff + 1.second)

      described_class.expired

      expect(lockout_digests).to eq(%w[recent])
    end
  end

  it "borra por lotes hasta vaciar lo vencido y una segunda pasada no falla" do
    stub_const("Identity::Purge::BATCH_SIZE", 2)
    5.times { |n| lockout("v-#{n}", last_failure_at: 8.days.ago) }

    expect([ described_class.expired, described_class.expired ]).to eq([ 5, 0 ])
  end

  it "no toca las sesiones ni la auditoría de ingreso" do
    Identity::Session.issue!(user:, now: 30.days.ago)
    Audit.record_auth(action: "auth.locked", metadata: { "email_digest" => "x" })

    expect { described_class.expired }.not_to change { [ Identity::Session.count, ApplicationRecord.connection.select_value("SELECT count(*) FROM auth_audit_events") ] }
  end

  # A failure that lands while the purge runs refreshes its row: the delete has to look at it again.
  context "con un fallo que entra a la vez" do
    self.use_transactional_tests = false

    after { delete_committed_identity_rows }

    # Asked from inside the open transaction: without clearing it, the statistics snapshot and the query cache answer with
    # what they saw the first time.
    def wait_until_blocked
      connection = ApplicationRecord.connection
      waiting = "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()"

      Timeout.timeout(10) do
        loop do
          connection.select_value("SELECT pg_stat_clear_snapshot()")
          break if connection.uncached { connection.select_value(waiting) }.positive?

          sleep 0.05
        end
      end
    end

    it "no borra la fila refrescada ni deja de borrar las demás" do
      stub_const("Identity::Purge::BATCH_SIZE", 2)
      %w[a b c].each { |digest| Identity::SignInLockout.create!(email_digest: digest, last_failure_at: 8.days.ago) }
      purge = nil

      ApplicationRecord.transaction do
        Identity::SignInLockout.where(email_digest: "a").update_all(last_failure_at: Time.current)
        purge = Thread.new { ApplicationRecord.connection_pool.with_connection { described_class.expired } }
        wait_until_blocked
      end

      expect(purge.value).to eq(2)
      expect(Identity::SignInLockout.pluck(:email_digest)).to eq([ "a" ])
    end
  end
end
