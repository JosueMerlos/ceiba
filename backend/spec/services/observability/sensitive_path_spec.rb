require "rails_helper"

RSpec.describe Observability::SensitivePath do
  let(:token) { "abcDEF123_-abcDEF123_-abcDEF123_-abcDEF123" }

  it "oculta el token de un enlace firmado en una ruta, con o sin subruta ni consulta", :aggregate_failures do
    expect(described_class.redact("/api/public/v1/c/rosa/manage/#{token}")).to eq("/api/public/v1/c/rosa/manage/[FILTERED]")
    expect(described_class.redact("/api/public/v1/c/rosa/manage/#{token}/availability?from=2026-11-16"))
      .to eq("/api/public/v1/c/rosa/manage/[FILTERED]/availability?from=2026-11-16")
    expect(described_class.redact("https://app.ceiba.test/c/rosa/manage/#{token}#x")).to eq("https://app.ceiba.test/c/rosa/manage/[FILTERED]#x")
  end

  it "oculta el token de una invitación en la API, en la página y codificado en una consulta", :aggregate_failures do
    invitation = "0190a1b2-1111-7222-8333-444455556666.#{token}"

    expect(described_class.redact("/api/v1/invitations/#{invitation}/accept")).to eq("/api/v1/invitations/[FILTERED]/accept")
    expect(described_class.redact("https://app.ceiba.test/invitacion/#{invitation}")).to eq("https://app.ceiba.test/invitacion/[FILTERED]")
    expect(described_class.redact("/login?next=%2Finvitacion%2F#{invitation.sub('.', '%2E')}")).to eq("/login?next=%2Finvitacion%2F[FILTERED]")
  end

  it "no toca las rutas de invitaciones por id" do
    path = "/api/v1/organizations/0190a1b2-1111-7222-8333-444455556666/invitations/0190a1b2-9999-7222-8333-444455556666/resend"

    expect(described_class.redact(path)).to eq(path)
  end

  it "oculta las claves de API tal como se generan", :aggregate_failures do
    Access::ApiKeys::Token::ENVIRONMENTS.each do |environment|
      key = Access::ApiKeys::Token.generate(environment:).token

      expect(described_class.redact("clave #{key} usada")).to eq("clave [FILTERED] usada")
    end
  end

  it "deja intacto lo demás", :aggregate_failures do
    expect(described_class.redact("/api/public/v1/c/rosa/appointments")).to eq("/api/public/v1/c/rosa/appointments")
    expect(described_class.redact(nil)).to be_nil
    expect(described_class.redact(200)).to eq(200)
  end

  it "oculta una clave de API en una frase, una URL o una cabecera, y deja su máscara", :aggregate_failures do
    key = "cb_live_#{'7Kq2M9xDaB' * 3}Z1"

    expect(described_class.redact("no sirve #{key}, avisa")).to eq("no sirve [FILTERED], avisa")
    expect(described_class.redact("/api/v1/x?token=#{key.sub('live', 'test')}&a=1")).to eq("/api/v1/x?token=[FILTERED]&a=1")
    expect(described_class.redact("Bearer #{key}")).to eq("Bearer [FILTERED]")
    expect(described_class.redact("cb_live_7Kq2M9xD")).to eq("cb_live_7Kq2M9xD")
  end
end
