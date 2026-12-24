require "rails_helper"

# Support turns the second factor off for someone who lost their phone and their backup codes.
RSpec.describe Identity::ResetTwoFactor do
  let!(:user) { create(:user, email: "ana@ceiba.test") }
  let!(:enrollment) do
    Identity::UserTwoFactor.start(user_id: user.id, account: user.email).tap do |started|
      Identity::UserTwoFactor.confirm(user_id: user.id, code: ROTP::TOTP.new(started.secret_key).now)
    end
  end

  def reset = described_class.call(email: " ANA@ceiba.test ", operator: "soporte@ceiba.test", reason: "Perdió el teléfono; identidad verificada por videollamada")

  it "apaga el segundo factor y deja inservibles el secreto y los códigos de antes", :aggregate_failures do
    reset

    expect(Identity::UserTwoFactor.enabled?(user.id)).to be(false)
    expect(Identity::UserTwoFactor.confirm(user_id: user.id, code: ROTP::TOTP.new(enrollment.secret_key).at(Time.current + 30))).to be(false)
    expect(Identity::UserBackupCode.where(user_id: user.id, used_at: nil)).to be_empty
    expect(Identity::UserBackupCode.where(user_id: user.id).count).to eq(8)
  end

  it "cierra las sesiones y los ingresos a medias", :aggregate_failures do
    session = Identity::Session.issue!(user:)
    pending = Identity::PendingSignIn.issue!(user:)

    reset

    expect(Identity::Session.find_active_by_token(session.token)).to be_nil
    expect(Identity::PendingSignIn.find_active_by_token(pending.token)).to be_nil
  end

  it "queda auditado con quién lo hizo y por qué" do
    reset

    event = Audit::AuthEvent.find_by!(action: "auth.two_factor_reset", user_id: user.id)
    expect(event.metadata).to eq("operator" => "soporte@ceiba.test", "reason" => "Perdió el teléfono; identidad verificada por videollamada")
  end

  it "sin operador o sin motivo no toca nada", :aggregate_failures do
    [ { operator: "", reason: "motivo" }, { operator: "soporte@ceiba.test", reason: "  " } ].each do |missing|
      expect { described_class.call(email: user.email, **missing) }.to raise_error(ArgumentError)
    end
    expect(Identity::UserTwoFactor.enabled?(user.id)).to be(true)
  end

  it "con un correo sin cuenta lo dice" do
    expect { described_class.call(email: "nadie@ceiba.test", operator: "a@b.test", reason: "motivo") }.to raise_error(ActiveRecord::RecordNotFound)
  end
end
