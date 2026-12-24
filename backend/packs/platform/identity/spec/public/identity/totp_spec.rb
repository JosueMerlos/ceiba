require "rails_helper"

RSpec.describe Identity::Totp do
  subject(:totp) { described_class.new(secret:) }

  let(:secret) { described_class.generate_secret }
  # 10 s into a 30 s step, so a few seconds of drift never cross a boundary.
  let(:now) { Time.utc(2026, 1, 15, 12, 0, 10) }
  let(:step) { now.to_i / 30 }

  def code_at(time) = ROTP::TOTP.new(secret).at(time)

  it "genera el QR con corrección de errores media: menos denso, más fácil de leer con el teléfono" do
    uri = totp.provisioning_uri(account: "ana@ceiba.test")

    expect(totp.qr_svg(account: "ana@ceiba.test")).to eq(RQRCode::QRCode.new(uri, level: :m).as_svg(viewbox: true, use_path: true))
  end

  it "acepta el código del paso actual y devuelve ese paso" do
    expect(totp.verify(code_at(now), now:)).to eq(step)
  end

  it "acepta el paso anterior y el siguiente" do
    accepted = [ -30, 30 ].map { |offset| totp.verify(code_at(now + offset), now:) }

    expect(accepted).to eq([ step - 1, step + 1 ])
  end

  it "rechaza códigos a dos pasos de distancia" do
    expect([ -60, 60 ].map { |offset| totp.verify(code_at(now + offset), now:) }).to all(be_nil)
  end

  it "rechaza un código de un paso ya usado o anterior a él" do
    expect(totp.verify(code_at(now), after_step: step, now:)).to be_nil
    expect(totp.verify(code_at(now - 30), after_step: step, now:)).to be_nil
  end

  it "acepta el paso actual cuando el último usado es el anterior" do
    expect(totp.verify(code_at(now), after_step: step - 1, now:)).to eq(step)
  end

  it "devuelve nil, sin fallar, ante un código malformado" do
    [ nil, "", "abcdef", "12345", "1234567" ].each do |code|
      expect(totp.verify(code, now:)).to be_nil, "aceptó #{code.inspect}"
    end
  end

  it "acepta el código escrito con un espacio en medio" do
    expect(totp.verify(code_at(now).insert(3, " "), now:)).to eq(step)
  end

  it "genera secretos distintos en base32" do
    expect(secret).to match(/\A[A-Z2-7]{32}\z/)
    expect(described_class.generate_secret).not_to eq(secret)
  end

  it "entrega la URI con el emisor y la cuenta, y el QR como SVG sin scripts" do
    uri = totp.provisioning_uri(account: "operador@ceiba.test")

    expect(uri).to start_with("otpauth://totp/").and include("issuer=Ceiba%20Plataforma").and include("operador%40ceiba.test")
    svg = totp.qr_svg(account: "operador@ceiba.test")
    expect(svg).to include("<svg").and include("viewBox")
    expect(svg).not_to include("<script")
  end
end
