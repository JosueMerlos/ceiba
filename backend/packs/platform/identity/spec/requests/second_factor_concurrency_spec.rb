require "rails_helper"

# Real race: two requests with the same pending sign-in and committed transactions.
RSpec.describe "Segundo paso del login en paralelo" do
  self.use_transactional_tests = false

  let!(:user) { create(:user) }

  after do
    OwnerConnection.with do |owner|
      owner.transaction do
        owner.execute("ALTER TABLE auth_audit_events DISABLE TRIGGER USER")
        %w[auth_audit_events pending_sign_ins sessions users].each { owner.execute("DELETE FROM #{it}") }
        owner.execute("ALTER TABLE auth_audit_events ENABLE TRIGGER USER")
      end
    end
  end

  it "el mismo ingreso pendiente abre una sola sesión" do # rubocop:disable RSpec/ExampleLength
    token = Identity::PendingSignIn.issue!(user:).token
    barrier = Concurrent::CyclicBarrier.new(2)

    results = Array.new(2) do
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          pending = Identity::PendingSession.resolve(token)
          raise "barrier timeout" unless barrier.wait(30)

          pending.complete!(ip: "203.0.113.9", user_agent: "test") { true }
          :opened
        rescue Identity::Unauthenticated
          :refused
        end
      end
    end.map(&:value)

    expect(results).to contain_exactly(:opened, :refused)
    expect(Identity::Session.where(user_id: user.id).count).to eq(1)
  end
end
