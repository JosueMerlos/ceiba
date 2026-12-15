require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe Appointments::MessageData do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company, name: "Estética Rosa", currency: "NIO") }
  let(:branch) do
    create_in(organization, :branch, company:, name: "Sucursal Centro", address: "Plaza El Sol, módulo 6, Managua", phone_e164: "+50522701234",
                                     time_zone: "America/Managua")
  end
  let(:professional) { create_in(organization, :professional, company:, display_name: "Rosa Martínez") }
  # Thursday 10 Dec 2026, 10:15 a. m. in Managua (UTC-6) = 16:15Z.
  let(:starts_at) { Time.utc(2026, 12, 10, 16, 15) }
  let(:appointment) { create(:appointment, professional:, branch:, starts_at:, ends_at: starts_at + 135.minutes) }
  let(:prices) { [ 50_000, 105_000 ] }
  let(:currency) { "NIO" }

  around { |example| with_tenant(organization) { example.run } }

  before do
    create(:appointment_service, appointment:, service: create(:service, company:, name: "Corte de dama"), position: 0, price_minor: prices[0], currency:)
    create(:appointment_service, appointment:, service: create(:service, company:, name: "Tinte completo"), position: 1, price_minor: prices[1], currency:)
  end

  def data(kind, now:) = described_class.call(appointment:, kind:, now:)

  it "la confirmación lleva los textos del tablero en la zona de la sucursal", :aggregate_failures do
    result = data(:confirmation, now: Time.utc(2026, 12, 8, 21, 5))

    expect(result).to include(
      "when_short" => "jueves 10 de diciembre, 10:15 a. m.", "when_long" => "Jueves 10 de diciembre, 10:15 a. m.",
      "services" => "Corte de dama + Tinte completo", "professional_name" => "Rosa Martínez", "branch_name" => "Sucursal Centro"
    )
    expect(result["details"]).to eq([
      [ "Cuándo", "Jueves 10 de diciembre, 10:15 a. m. a 12:30 p. m." ],
      [ "Servicios", "Corte de dama · Tinte completo" ],
      [ "Con", "Rosa Martínez" ],
      [ "Dónde", "Sucursal Centro · Plaza El Sol, módulo 6, Managua",
        { "label" => "Cómo llegar", "url" => "https://www.google.com/maps/search/?api=1&query=Plaza+El+Sol%2C+m%C3%B3dulo+6%2C+Managua" } ]
    ])
    expect(result["note"]).to eq("Para cambiarla o cancelarla, llame al 2270 1234. Total C$ 1,550, se paga en el local.")
    expect(result["contact_line"]).to eq("Estética Rosa · Plaza El Sol, módulo 6, Managua · 2270 1234")
    expect(result.keys).not_to include("action", "unsubscribe_url")
  end

  it "el recordatorio del día anterior dice «mañana» y la hora", :aggregate_failures do
    result = data(:reminder, now: Time.utc(2026, 12, 9, 16, 15))

    expect(result).to include("when_short" => "mañana a las 10:15 a. m.", "day_label" => "mañana", "day_title" => "Mañana",
                              "when_at" => "jueves 10 de diciembre a las 10:15 a. m.")
  end

  it "el recordatorio del mismo día dice «hoy»; uno de varios días antes nombra el día" do
    expect(data(:reminder, now: Time.utc(2026, 12, 10, 14, 15)).values_at("day_label", "day_title")).to eq(%w[hoy Hoy])
    expect(data(:reminder, now: Time.utc(2026, 12, 7, 16)).values_at("day_label", "day_title")).to eq([ "el jueves", "El jueves" ])
  end

  it "el día lo decide la zona de la sucursal, no UTC: a las 23:30 locales del miércoles, la cita del jueves es «mañana»" do
    # 23:30 Wednesday in Managua is already Thursday 05:30Z.
    expect(data(:reminder, now: Time.utc(2026, 12, 10, 5, 30))["day_label"]).to eq("mañana")
  end

  context "con una sucursal en una zona con horario de verano" do
    let(:starts_at) { Time.utc(2026, 7, 2, 14) }

    before { branch.update!(time_zone: "America/New_York") }

    it "la hora local es la de esa fecha (EDT, UTC-4)" do
      expect(data(:confirmation, now: Time.utc(2026, 6, 30))["when_long"]).to eq("Jueves 2 de julio, 10:00 a. m.")
    end
  end

  it "sin dirección ni teléfono de la sucursal no inventa enlaces ni teléfonos", :aggregate_failures do
    branch.update!(address: nil, phone_e164: nil)
    result = data(:confirmation, now: Time.utc(2026, 12, 8))

    expect(result["details"].last).to eq([ "Dónde", "Sucursal Centro" ])
    expect(result["note"]).to eq("Total C$ 1,550, se paga en el local.")
    expect(result["contact_line"]).to eq("Estética Rosa")
  end

  context "con precios en dólares y centavos" do
    let(:prices) { [ 2_025, 2_025 ] }
    let(:currency) { "USD" }

    it "usa US$ y dos decimales" do
      expect(data(:confirmation, now: Time.utc(2026, 12, 8))["note"]).to end_with("Total US$ 40.50, se paga en el local.")
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
