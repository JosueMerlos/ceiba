require "rails_helper"

# In its own file: the probe routes are dropped with a full route reload, which would also drop the ones other specs draw.
RSpec.describe "404 de la API de plataforma y bloqueo por rutas inexistentes" do
  include ActiveSupport::Testing::TimeHelpers
  include_context "con la sonda de plataforma"

  let(:ip) { "203.0.113.10" }

  around do |example|
    Rack::Attack.enabled = true
    Rack::Attack.reset!
    travel_to(Time.utc(2026, 11, 9, 12, 0, 1)) { example.run }
  ensure
    Rack::Attack.reset!
    Rack::Attack.enabled = false
  end

  def eleven_gets(path)
    host!(StaffAuthenticationHelpers::HOST)
    11.times { get path, headers: { "REMOTE_ADDR" => ip } }
  end

  it "los 404 de una ruta protegida cuentan para el bloqueo como los de una inexistente: no se distinguen" do
    eleven_gets "/api/v1/platform/probes"

    expect(response).to have_http_status(:too_many_requests)
  end

  it "los 404 de auth/* no cuentan: el ingreso comprueba la sesión en cada visita" do
    eleven_gets "/api/v1/platform/auth/session"

    expect(response).to have_http_status(:not_found)
  end
end
