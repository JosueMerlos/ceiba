require "rails_helper"

RSpec.describe Backoffice::Session do
  let(:staff) { create(:platform_staff) }
  let(:now) { Time.utc(2026, 1, 15, 12) }

  describe "pendiente de MFA" do
    let!(:pending) { described_class.issue_pending!(staff:, now:) }

    it "se encuentra como pendiente y nunca como completa" do
      expect(described_class.find_pending(pending.token, now:)).to eq(pending)
      expect(described_class.find_full(pending.token, now:)).to be_nil
    end

    it "vence a los 10 minutos" do
      expect(described_class.find_pending(pending.token, now: now + 9.minutes)).to eq(pending)
      expect(described_class.find_pending(pending.token, now: now + 10.minutes)).to be_nil
    end
  end

  describe "completa" do
    let!(:full) { described_class.issue_full!(staff:, now:) }

    it "se encuentra como completa y nunca como pendiente" do
      expect(described_class.find_full(full.token, now:)).to eq(full)
      expect(described_class.find_pending(full.token, now:)).to be_nil
    end

    it "vence a los 30 minutos sin uso" do
      expect(described_class.find_full(full.token, now: now + 29.minutes)).to eq(full)
      expect(described_class.find_full(full.token, now: now + 30.minutes)).to be_nil
    end

    it "vence a las 12 horas aunque haya uso" do
      full.update_columns(last_seen_at: now + 12.hours)

      expect(described_class.find_full(full.token, now: now + 12.hours - 1.second)).to eq(full)
      expect(described_class.find_full(full.token, now: now + 12.hours)).to be_nil
    end

    it "la actividad renueva la inactividad, como mucho una vez por minuto" do
      full.touch_activity!(now: now + 30.seconds)
      expect(full.reload.last_seen_at).to eq(now)

      full.touch_activity!(now: now + 20.minutes)
      expect(described_class.find_full(full.token, now: now + 45.minutes)).to eq(full)
    end

    it "un token desconocido, vacío o revocado no encuentra nada" do
      expect([ "otro", "", nil ].map { |token| described_class.find_full(token, now:) }).to all(be_nil)

      expect(full.revoke!(now:)).to be(true)
      expect(described_class.find_full(full.token, now:)).to be_nil
    end

    it "revocar dos veces solo cuenta la primera" do
      other = described_class.find_full(full.token, now:)

      expect([ full.revoke!(now:), other.revoke!(now:) ]).to eq([ true, false ])
    end
  end

  it "no guarda el token en claro, solo su digest" do
    session = described_class.issue_full!(staff:, now:)
    stored = described_class.connection.select_one("SELECT * FROM platform_sessions WHERE id = '#{session.id}'")

    expect(stored["token_digest"]).to eq(OpenSSL::Digest::SHA256.hexdigest(session.token))
    expect(stored.values.join(" ")).not_to include(session.token)
  end

  it "con el operador desactivado no se encuentra ninguna sesión" do
    pending = described_class.issue_pending!(staff:, now:)
    full = described_class.issue_full!(staff:, now:)
    staff.update!(active: false)

    expect(described_class.find_pending(pending.token, now:)).to be_nil
    expect(described_class.find_full(full.token, now:)).to be_nil
  end
end
