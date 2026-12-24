require "rails_helper"

# Real races with committed transactions.
RSpec.describe "Restablecer la contraseña en paralelo" do
  self.use_transactional_tests = false

  let!(:user) { create(:user) }

  after do
    OwnerConnection.with do |owner|
      owner.transaction do
        owner.execute("ALTER TABLE auth_audit_events DISABLE TRIGGER USER")
        %w[auth_audit_events password_resets pending_sign_ins sessions sign_in_lockouts users].each { owner.execute("DELETE FROM #{it}") }
        owner.execute("ALTER TABLE auth_audit_events ENABLE TRIGGER USER")
      end
    end
  end

  def in_parallel(*blocks)
    barrier = Concurrent::CyclicBarrier.new(blocks.size)
    blocks.map do |block|
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          raise "barrier timeout" unless barrier.wait(30)

          block.call
        rescue Identity::Error => error
          error.class
        end
      end
    end.map(&:value)
  end

  it "de dos confirmaciones del mismo enlace gana una" do
    token = Identity::PasswordReset.issue!(user:).token

    results = in_parallel(*%w[primera-contraseña-larga segunda-contraseña-larga].map { |password| -> { Identity::ResetPassword.call(token:, password:) } })

    expect(results).to contain_exactly(nil, Identity::ResetLinkInvalid)
  end

  it "un login con la contraseña vieja no deja sesión viva tras el cambio" do
    old = AuthenticationHelpers::DEFAULT_PASSWORD
    token = Identity::PasswordReset.issue!(user:).token

    in_parallel(
      -> { Identity::Authenticate.call(email: user.email, password: old, ip: "203.0.113.9", user_agent: "t", previous_token: nil) },
      -> { Identity::ResetPassword.call(token:, password: "nueva-contraseña-larga") }
    )

    expect(Identity::Session.where(user_id: user.id, revoked_at: nil)).to be_empty
  end
end
