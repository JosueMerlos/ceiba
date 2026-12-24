require "rails_helper"

# Outside auth/*, whoever is not a signed-in operator on the back-office host gets the same answer as for a route that
# does not exist: same status, headers and body (instance, request_id and what derives from them aside).
RSpec.describe "404 uniforme de la API de plataforma" do
  include_context "con la sonda de plataforma"

  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }
  let(:probe) { "/api/v1/platform/probes" }
  let(:admin) { StaffAuthenticationHelpers::HOST }
  let(:panel) { "www.example.com" }

  def shape
    headers = response.headers.to_h.except("x-request-id", "x-runtime", "content-length", "server-timing", "etag", "set-cookie")
    [ response.status, headers, response.parsed_body.except("instance", "request_id") ]
  end

  # What a path nobody drew answers to the same request.
  def nonexistent(verb = :get, host: admin, **options)
    host!(host)
    process(verb, "/api/v1/platform/no-existe", **options)
    shape
  end

  def answer(path, verb = :get, host: admin, **options)
    host!(host)
    process(verb, path, **options)
    shape
  end

  # Signs in over HTTP and returns what a test needs to replay the session: the CSRF token and the raw cookie.
  def full_session
    csrf = sign_in_staff(staff)
    [ csrf, cookies[StaffAuthenticationHelpers::COOKIE] ]
  end

  # The test jar is per host: send the cookie by hand to reach the other one.
  def cookie_header(token) = { "Cookie" => "#{StaffAuthenticationHelpers::COOKIE}=#{token}" }

  [ "sin cookie", "con sesión del panel", "con una sesión pendiente", "con una sesión vencida", "con el operador desactivado" ].each do |situation|
    it "#{situation}, la sonda es idéntica a una ruta inexistente" do
      case situation
      when "con sesión del panel" then sign_in
      when "con una sesión pendiente" then start_staff_sign_in(staff)
      when "con una sesión vencida"
        sign_in_staff(staff)
        travel 31.minutes
      when "con el operador desactivado"
        sign_in_staff(staff)
        staff.update!(active: false)
      end

      expect(answer(probe)).to eq(nonexistent)
      expect(answer(probe, host: panel)).to eq(nonexistent(host: panel))
      expect(response.parsed_body["code"]).to eq("route.not_found")
    end
  end

  it "en el host del panel, ni una sesión completa de operador la encuentra" do
    headers = cookie_header(full_session.last)

    expect(answer(probe, host: panel, headers:)).to eq(nonexistent(host: panel, headers:))
    expect(response).to have_http_status(:not_found)
  end

  it "una ruta real responde con sesión completa solo en el host del back-office" do
    headers = cookie_header(full_session.last)

    expect(answer("/api/v1/platform/auth/session", headers:).first).to eq(200)
    expect(answer("/api/v1/platform/auth/session", host: panel, headers:)).to eq(nonexistent(host: panel, headers:))
  end

  it "con sesión completa la sonda responde, y una mutación sin CSRF es el mismo 404" do
    csrf = full_session.first
    expect(answer(probe).first).to eq(200)
    expect(answer(probe, :post, headers: staff_headers(csrf), as: :json).first).to eq(201)

    expect(answer(probe, :post, headers: staff_headers, as: :json)).to eq(nonexistent(:post, headers: staff_headers, as: :json))
  end

  it "una mutación con el Origin del panel es el mismo 404 fuera de auth/* y 403 dentro" do
    csrf = full_session.first
    headers = { "Origin" => "http://www.example.com", "X-CSRF-Token" => csrf }

    expect(answer(probe, :post, headers:, as: :json)).to eq(nonexistent(:post, headers:, as: :json))
    expect(answer("/api/v1/platform/auth/login", :post, headers:, params: { email: staff.email, password: "x" }, as: :json).first).to eq(403)
  end

  it "el panel rechaza las mutaciones con el Origin del back-office" do
    signed = sign_in

    delete "/api/v1/auth/logout", headers: signed.csrf_headers.merge("Origin" => StaffAuthenticationHelpers::ORIGIN), as: :json

    expect([ response.status, response.parsed_body["code"] ]).to eq([ 403, "auth.origin_forbidden" ])
  end

  it "JSON mal formado sin sesión no delata que la ruta existe" do
    options = { params: "{no es json", headers: staff_headers.merge("Content-Type" => "application/json") }

    expect(answer(probe, :post, **options)).to eq(nonexistent(:post, **options))
    expect(response).to have_http_status(:not_found)
  end

  it "con sesión completa, el JSON mal formado es un 400 como en el resto de la API" do
    csrf = full_session.first

    answer(probe, :post, params: "{no es json", headers: staff_headers(csrf).merge("Content-Type" => "application/json"))

    expect([ response.status, response.parsed_body["code"] ]).to eq([ 400, "request.malformed" ])
  end

  it "sin BACKOFFICE_ORIGIN la superficie entera desaparece" do
    headers = cookie_header(full_session.last)
    allow(Rails.configuration.x.backoffice).to receive(:origin).and_return(nil)

    expect(answer(probe, headers:)).to eq(nonexistent(headers:))
    expect(answer("/api/v1/platform/auth/session", headers:).first).to eq(404)
    expect(answer("/api/v1/platform/auth/login", :post, params: {}, as: :json).first).to eq(404)
  end
end
