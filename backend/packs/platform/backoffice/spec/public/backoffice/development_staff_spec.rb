require "rails_helper"

RSpec.describe Backoffice::DevelopmentStaff do
  let(:staff) { Backoffice::Staff.find_by!(email: described_class::EMAIL) }

  it "siembra un operador con el 2FA activo y el secreto documentado, una sola vez", :aggregate_failures do
    2.times { described_class.ensure! }

    expect(Backoffice::Staff.count).to eq(1)
    expect(staff).to be_totp_enabled
    expect(staff.totp_secret).to eq(described_class::TOTP_SECRET)
    expect(staff.authenticate(described_class::PASSWORD)).to be_truthy
  end

  it "volver a sembrar no toca el último código usado" do
    described_class.ensure!
    staff.update_columns(totp_last_step: 42)

    described_class.ensure!

    expect(staff.reload.totp_last_step).to eq(42)
  end

  it "lanza en producción sin crear nada" do
    allow(Rails.env).to receive(:production?).and_return(true)

    expect { described_class.ensure! }.to raise_error(/producción/)
    expect(Backoffice::Staff.count).to eq(0)
  end
end
