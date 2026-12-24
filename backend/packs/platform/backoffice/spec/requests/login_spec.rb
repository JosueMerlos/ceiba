require "rails_helper"

RSpec.describe "POST /api/v1/platform/auth/login" do
  let(:staff) { create(:platform_staff, :enrolled) }

  def events = ApplicationRecord.connection.select_all("SELECT action, staff_id, metadata, ip FROM platform_audit_events ORDER BY created_at").to_a

  it "con la contraseña correcta deja una sesión pendiente, sin datos del operador", :aggregate_failures do
    staff_post("login", { email: staff.email, password: StaffAuthenticationHelpers::PASSWORD })

    expect(response).to have_http_status(:ok)
    expect(response.parsed_body["data"].keys).to contain_exactly("step", "csrf_token", "expires_at")
    expect(response.parsed_body.dig("data", "step")).to eq("verify")
    expect(Backoffice::Session.find_pending(cookies[StaffAuthenticationHelpers::COOKIE])).to be_present
    expect(response.headers["Cache-Control"]).to include("no-store")
  end

  it "un byte nulo en el correo o la contraseña responde 400, no 500" do
    statuses = [ { email: "a\u0000@ceiba.test", password: StaffAuthenticationHelpers::PASSWORD }, { email: staff.email, password: "x\u0000" } ].map do |params|
      staff_post("login", params)
      response.status
    end

    expect(statuses).to eq([ 400, 400 ])
  end

  it "un User-Agent que no es UTF-8 no rompe el ingreso ni pierde su auditoría" do
    host!(StaffAuthenticationHelpers::HOST)
    post "/api/v1/platform/auth/login", params: { email: staff.email, password: "equivocada-12345" }, as: :json,
      headers: staff_headers.merge("User-Agent" => "navegador \xFF".b)

    expect(response).to have_http_status(:unauthorized)
    expect(events.map { _1["action"] }).to eq([ "staff.login_failed" ])
  end

  # The per-email limit reads the body: credentials taken from anywhere else would not be counted.
  it "solo lee las credenciales del cuerpo: en la query no sirven, ni con un señuelo en el cuerpo" do
    query = Rack::Utils.build_query(email: staff.email, password: StaffAuthenticationHelpers::PASSWORD)

    statuses = [ {}, { email: "otra@ceiba.test" } ].map do |body|
      staff_post("login?#{query}", body)
      response.status
    end

    expect(statuses).to eq([ 400, 400 ])
  end

  it "la cookie es HttpOnly" do
    staff_post("login", { email: staff.email, password: StaffAuthenticationHelpers::PASSWORD })

    expect(Array(response.headers["Set-Cookie"]).join).to match(/ceiba_platform_session=.*httponly/i)
  end

  it "a un operador sin 2FA le pide activarlo" do
    staff_post("login", { email: create(:platform_staff).email, password: StaffAuthenticationHelpers::PASSWORD })

    expect(response.parsed_body.dig("data", "step")).to eq("enroll")
  end

  it "correo inexistente, contraseña mala y operador inactivo responden igual, y siempre calculan bcrypt" do
    inactive = create(:platform_staff, active: false)
    allow(BCrypt::Engine).to receive(:hash_secret).and_call_original

    bodies = [
      [ "nadie@ceiba.test", StaffAuthenticationHelpers::PASSWORD ], [ staff.email, "contraseña-equivocada" ],
      [ inactive.email, StaffAuthenticationHelpers::PASSWORD ]
    ].map do |email, password|
      staff_post("login", { email:, password: })
      [ response.status, response.parsed_body.slice("code", "title") ]
    end

    expect(bodies.uniq).to eq([ [ 401, { "code" => "auth.invalid_credentials", "title" => bodies.first.last["title"] } ] ])
    expect(BCrypt::Engine).to have_received(:hash_secret).at_least(3).times
  end

  it "audita el intento fallido con un seudónimo del correo y la IP" do
    staff_post("login", { email: "Nadie@Ceiba.test", password: "contraseña-equivocada" })

    expect(events.map { _1["action"] }).to eq([ "staff.login_failed" ])
    expect(JSON.parse(events.first["metadata"])).to eq("email_digest" => Audit.pseudonymize("nadie@ceiba.test"))
    expect(events.first["ip"].to_s).to eq("127.0.0.1")
  end

  it "audita el login correcto" do
    staff_post("login", { email: staff.email, password: StaffAuthenticationHelpers::PASSWORD })

    expect(events.map { [ _1["action"], _1["staff_id"] ] }).to eq([ [ "staff.login_succeeded", staff.id ] ])
  end

  it "un login nuevo revoca la sesión que traía el navegador" do
    start_staff_sign_in(staff)
    first = cookies[StaffAuthenticationHelpers::COOKIE]

    start_staff_sign_in(staff)

    expect(Backoffice::Session.find_pending(first)).to be_nil
  end

  it "desde otro origen responde 403" do
    host!(StaffAuthenticationHelpers::HOST)
    post "/api/v1/platform/auth/login", params: { email: staff.email, password: StaffAuthenticationHelpers::PASSWORD },
      headers: { "Origin" => "http://www.example.com" }, as: :json

    expect([ response.status, response.parsed_body["code"] ]).to eq([ 403, "auth.origin_forbidden" ])
  end
end
