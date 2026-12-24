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

  def eleven_gets(path, host: StaffAuthenticationHelpers::HOST, method: :get)
    host!(host)
    11.times { public_send(method, path, headers: { "REMOTE_ADDR" => ip }) }
  end

  # The request id differs on every response; everything else must be identical for real and invented routes.
  def answer_of(path)
    host!(StaffAuthenticationHelpers::HOST)
    get path, headers: { "REMOTE_ADDR" => ip }
    [ response.status, response.parsed_body.except("request_id", "instance"), response.headers.to_h.keys.sort ]
  end

  it "una pantalla con la sesión vencida no bloquea la IP de la oficina" do
    eleven_gets "/api/v1/platform/probes"

    expect(response).to have_http_status(:not_found)
    get "/api/health", headers: { "REMOTE_ADDR" => ip }
    expect(response).to have_http_status(:ok)
  end

  it "una ruta inventada bajo el prefijo recibe el mismo trato y la misma respuesta que una real" do
    invented = answer_of("/api/v1/platform/does-not-exist")
    real = answer_of("/api/v1/platform/probes")
    eleven_gets "/api/v1/platform/does-not-exist"

    expect(invented).to eq(real)
    expect(response).to have_http_status(:not_found)
  end

  it "la ruta con barras dobles y HEAD reciben el mismo trato" do
    eleven_gets "//api//v1/platform/does-not-exist"
    expect(response).to have_http_status(:not_found)

    eleven_gets "/api/v1/platform/does-not-exist", method: :head
    expect(response).to have_http_status(:not_found)
  end

  it "en el host del panel el mismo prefijo sigue contando" do
    eleven_gets "/api/v1/platform/probes", host: "app.ceiba.test"

    expect(response).to have_http_status(:too_many_requests)
  end

  it "en el back-office, lo que está fuera del prefijo sigue contando" do
    eleven_gets "/api/v1/platformX/probes"

    expect(response).to have_http_status(:too_many_requests)
  end

  it "los 404 de auth/* no cuentan: el ingreso comprueba la sesión en cada visita" do
    eleven_gets "/api/v1/platform/auth/session"

    expect(response).to have_http_status(:not_found)
  end
end
