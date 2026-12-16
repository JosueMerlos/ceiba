require "rails_helper"

RSpec.describe Observability::SensitivePath do
  let(:token) { "abcDEF123_-abcDEF123_-abcDEF123_-abcDEF123" }

  it "oculta el token de un enlace firmado en una ruta, con o sin subruta ni consulta", :aggregate_failures do
    expect(described_class.redact("/api/public/v1/c/rosa/manage/#{token}")).to eq("/api/public/v1/c/rosa/manage/[FILTERED]")
    expect(described_class.redact("/api/public/v1/c/rosa/manage/#{token}/availability?from=2026-11-16"))
      .to eq("/api/public/v1/c/rosa/manage/[FILTERED]/availability?from=2026-11-16")
    expect(described_class.redact("https://app.ceiba.test/c/rosa/manage/#{token}#x")).to eq("https://app.ceiba.test/c/rosa/manage/[FILTERED]#x")
  end

  it "deja intacto lo demás", :aggregate_failures do
    expect(described_class.redact("/api/public/v1/c/rosa/appointments")).to eq("/api/public/v1/c/rosa/appointments")
    expect(described_class.redact(nil)).to be_nil
    expect(described_class.redact(200)).to eq(200)
  end
end
