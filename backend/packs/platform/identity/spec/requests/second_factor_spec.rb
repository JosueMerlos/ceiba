require "rails_helper"

# The panel's second step. Who must have it is decided outside identity: here it is stubbed.
RSpec.describe "Segundo paso del login del panel" do
  include ActiveSupport::Testing::TimeHelpers

  let(:password) { "contraseña-segura-1" }
  let(:user) { create(:user, email: "admin@ceiba.test", password:) }
  let(:required) { [ user.id ] }
  let(:cookie_name) { Api::SessionCookie.name }

  around do |example|
    flag = Rails.configuration.x.auth.second_factor_at_login
    resolver = Identity::SecondFactorRequirement.resolver
    Rails.configuration.x.auth.second_factor_at_login = true
    Identity::SecondFactorRequirement.resolver = ->(user_id) { required.include?(user_id) }
    example.run
  ensure
    Rails.configuration.x.auth.second_factor_at_login = flag
    Identity::SecondFactorRequirement.resolver = resolver
    travel_back
  end

  def body = response.parsed_body
  def data = body.fetch("data")

  def login(email: user.email, browser: self)
    browser.post "/api/v1/auth/login", params: { email:, password: }, as: :json
    browser.response
  end

  def pending_headers = { "X-CSRF-Token" => data.fetch("csrf_token") }

  def second_factor(params, headers:, browser: self)
    browser.post "/api/v1/auth/second-factor", params:, headers:, as: :json
    browser.response
  end

  def enroll_and_confirm
    login
    headers = pending_headers
    post "/api/v1/auth/second-factor/enrollment", headers:, as: :json
    enrollment = data
    post "/api/v1/auth/second-factor/enrollment/confirmation",
      params: { totp_code: ROTP::TOTP.new(enrollment.fetch("secret_key")).now }, headers:, as: :json
    enrollment
  end

  # An account whose second factor is already on, and nobody signed in.
  def protected_account
    enrollment = enroll_and_confirm
    reset!
    travel 31.seconds
    enrollment
  end

  def totp(enrollment) = ROTP::TOTP.new(enrollment.fetch("secret_key")).at(Time.current)

  it "quien debe tenerlo y no lo tiene recibe 202 y todavía no tiene sesión", :aggregate_failures do
    login

    expect(response).to have_http_status(:accepted)
    expect(data).to include("step" => "enroll", "csrf_token" => a_string_matching(/\A\h{64}\z/))
    get "/api/v1/auth/session"
    expect(response).to have_http_status(:unauthorized)
    get "/api/v1/me"
    expect(response).to have_http_status(:unauthorized)
  end

  it "activar el segundo paso abre la sesión con un token nuevo", :aggregate_failures do
    login
    pending_token = cookies[cookie_name]
    headers = pending_headers
    post "/api/v1/auth/second-factor/enrollment", headers:, as: :json
    expect(data.fetch("backup_codes").size).to eq(8)
    post "/api/v1/auth/second-factor/enrollment/confirmation",
      params: { totp_code: ROTP::TOTP.new(data.fetch("secret_key")).now }, headers:, as: :json

    expect(response).to have_http_status(:ok)
    expect(data.dig("user", "email")).to eq(user.email)
    expect(cookies[cookie_name]).not_to eq(pending_token)
    get "/api/v1/auth/session"
    expect(response).to have_http_status(:ok)
  end

  it "en el paso de activar no vale un código del secreto recién generado como si ya estuviera activo" do
    login
    headers = pending_headers
    post "/api/v1/auth/second-factor/enrollment", headers:, as: :json

    second_factor({ totp_code: totp(data) }, headers:)

    expect(response).to have_http_status(:unprocessable_content)
    get "/api/v1/auth/session"
    expect(response).to have_http_status(:unauthorized)
  end

  it "ya activo pide el código, y el pendiente no sirve dos veces", :aggregate_failures do
    enrollment = protected_account
    login
    expect(data).to include("step" => "verify")
    headers = pending_headers
    pending_token = cookies[cookie_name]

    second_factor({ totp_code: totp(enrollment) }, headers:)
    expect(response).to have_http_status(:ok)

    replay = open_session
    replay.cookies[cookie_name] = pending_token
    travel 31.seconds
    second_factor({ totp_code: totp(enrollment) }, headers:, browser: replay)
    expect(replay.response).to have_http_status(:unauthorized)
  end

  it "un código erróneo no gasta el pendiente y queda auditado", :aggregate_failures do
    enrollment = protected_account
    login
    headers = pending_headers

    second_factor({ totp_code: "000000" }, headers:)
    expect(response).to have_http_status(:unprocessable_content)
    expect(body["code"]).to eq("auth.totp_invalid")
    expect(Audit::AuthEvent.where(action: "auth.second_factor_failed", user_id: user.id).count).to eq(1)

    second_factor({ totp_code: totp(enrollment) }, headers:)
    expect(response).to have_http_status(:ok)
  end

  it "un código de respaldo entra una sola vez", :aggregate_failures do
    code = protected_account.fetch("backup_codes").first
    login
    second_factor({ backup_code: code }, headers: pending_headers)
    expect(response).to have_http_status(:ok)

    reset!
    login
    second_factor({ backup_code: code }, headers: pending_headers)
    expect(response).to have_http_status(:unprocessable_content)
  end

  it "sin el token CSRF del pendiente responde 403 y no abre nada", :aggregate_failures do
    enrollment = protected_account
    login

    second_factor({ totp_code: totp(enrollment) }, headers: {})

    expect(response).to have_http_status(:forbidden)
    expect(Identity::Session.where(user_id: user.id, revoked_at: nil).count).to eq(0).or eq(1)
    get "/api/v1/auth/session"
    expect(response).to have_http_status(:unauthorized)
  end

  it "a los 10 minutos el pendiente vence" do
    enrollment = protected_account
    login
    headers = pending_headers
    travel 10.minutes + 1.second

    second_factor({ totp_code: totp(enrollment) }, headers:)

    expect(response).to have_http_status(:unauthorized)
  end

  it "salir del segundo paso invalida el pendiente", :aggregate_failures do
    enrollment = protected_account
    login
    headers = pending_headers
    pending_token = cookies[cookie_name]

    delete "/api/v1/auth/second-factor", headers: headers
    expect(response).to have_http_status(:no_content)

    cookies[cookie_name] = pending_token
    second_factor({ totp_code: totp(enrollment) }, headers:)
    expect(response).to have_http_status(:unauthorized)
  end

  it "la contraseña correcta cierra la sesión que el navegador traía", :aggregate_failures do
    other = create(:user, password:)
    signed_in = sign_in(other)
    login

    stale = open_session
    stale.cookies[cookie_name] = signed_in.session_token
    stale.get "/api/v1/auth/session"
    expect(stale.response).to have_http_status(:unauthorized)
  end

  it "los intentos se cuentan por cuenta: agotarlos no bloquea a otra detrás de la misma IP", :aggregate_failures do
    neighbour = create(:user, password:)
    required << neighbour.id
    protected_account
    Rack::Attack.enabled = true
    Rack::Attack.reset!
    login
    headers = pending_headers
    statuses = Array.new(11) { second_factor({ totp_code: "000000" }, headers:).status }
    expect(statuses.last).to eq(429)

    other = open_session
    sign_in(neighbour, password:, browser: other)
    expect(other.response).to have_http_status(:ok)
  ensure
    Rack::Attack.reset!
    Rack::Attack.enabled = false
  end

  it "quien ya entró sigue entrando con el helper de los specs, con un código de respaldo" do
    protected_account

    sign_in(user, password:)

    expect(response).to have_http_status(:ok)
  end

  context "cuando nadie exige el segundo paso y la cuenta no lo activó" do
    let(:required) { [] }

    it "entra como siempre, con 200 y la sesión" do
      login

      expect(response).to have_http_status(:ok)
      expect(data.keys).to contain_exactly("user", "csrf_token", "expires_at")
    end
  end

  context "cuando está apagada la exigencia" do
    it "entra directo aunque el rol lo pida" do
      Rails.configuration.x.auth.second_factor_at_login = false

      login

      expect(response).to have_http_status(:ok)
    end
  end
end
