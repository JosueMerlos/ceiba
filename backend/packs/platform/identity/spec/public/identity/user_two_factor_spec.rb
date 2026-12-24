require "rails_helper"

RSpec.describe Identity::UserTwoFactor do
  include ActiveSupport::Testing::TimeHelpers

  let(:user) { create(:user) }

  def code_for(secret, at: Time.current) = ROTP::TOTP.new(secret).at(at)

  def enrolled(account: user)
    secret = described_class.start(user_id: account.id, account: account.email).secret_key
    described_class.confirm(user_id: account.id, code: code_for(secret))
    secret
  end

  describe ".start" do
    it "devuelve el secreto, el QR y ocho códigos de respaldo, sin activar nada" do
      enrollment = described_class.start(user_id: user.id, account: user.email)

      expect(enrollment.backup_codes.size).to eq(8)
      expect(enrollment.qr_svg).to include("<svg")
      expect(described_class.enabled?(user.id)).to be(false)
    end

    it "al reiniciar una activación a medias cambia el secreto y los códigos" do
      first = described_class.start(user_id: user.id, account: user.email)
      second = described_class.start(user_id: user.id, account: user.email)

      expect(second.secret_key).not_to eq(first.secret_key)
      expect(second.backup_codes).not_to eq(first.backup_codes)
    end

    it "no reemplaza un 2FA ya activo" do
      secret = enrolled

      expect { described_class.start(user_id: user.id, account: user.email) }.to raise_error(Identity::TotpAlreadyEnabled)
      travel(31.seconds) { expect(described_class.verify(user_id: user.id, code: code_for(secret))).to be(true) }
    end

    it "no guarda el secreto en claro" do
      secret = described_class.start(user_id: user.id, account: user.email).secret_key

      stored = ApplicationRecord.connection.select_value("SELECT secret FROM user_totp_credentials")

      expect(stored).not_to include(secret)
    end
  end

  describe ".confirm" do
    it "activa con un código válido y lo audita sin secreto ni código" do
      secret = enrolled

      expect(described_class.enabled?(user.id)).to be(true)
      event = ApplicationRecord.connection.select_one("SELECT user_id, metadata::text AS metadata FROM auth_audit_events WHERE action = 'auth.totp_enabled'")
      expect(event["user_id"]).to eq(user.id)
      expect(event["metadata"]).not_to include(secret)
    end

    it "no activa con un código erróneo" do
      described_class.start(user_id: user.id, account: user.email)

      expect(described_class.confirm(user_id: user.id, code: "000000x")).to be(false)
      expect(described_class.enabled?(user.id)).to be(false)
    end

    it "sin activación iniciada devuelve falso" do
      expect(described_class.confirm(user_id: user.id, code: "123456")).to be(false)
    end
  end

  describe ".verify" do
    it "no acepta dos veces el mismo código" do
      secret = enrolled

      travel(31.seconds) do
        code = code_for(secret)

        expect(described_class.verify(user_id: user.id, code:)).to be(true)
        expect(described_class.verify(user_id: user.id, code:)).to be(false)
      end
    end

    it "no acepta un código antes de activar" do
      secret = described_class.start(user_id: user.id, account: user.email).secret_key

      expect(described_class.verify(user_id: user.id, code: code_for(secret))).to be(false)
    end
  end

  describe ".enabled_ids" do
    it "devuelve solo quienes tienen el 2FA activo" do
      pending = create(:user)
      described_class.start(user_id: pending.id, account: pending.email)
      enrolled

      expect(described_class.enabled_ids([ user.id, pending.id ])).to eq(Set[user.id])
    end
  end
end
