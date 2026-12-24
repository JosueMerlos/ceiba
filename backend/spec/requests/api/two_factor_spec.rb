require "rails_helper"

RSpec.describe "Activar el segundo factor desde el panel" do
  let(:user) { create(:user, password: "una clave bien larga") }
  let(:headers) { sign_in(user, password: "una clave bien larga").csrf_headers }

  def start(password = "una clave bien larga") = post("/api/v1/auth/totp", params: { password: }, headers:, as: :json)

  def confirm(totp_code) = post("/api/v1/auth/totp/confirmation", params: { totp_code: }, headers:, as: :json)

  def outcome = [ response.status, response.parsed_body&.dig("code") ]

  it "con la contraseña entrega el secreto y los códigos, y un código lo activa", :aggregate_failures do
    start
    secret = response.parsed_body.dig("data", "secret_key")
    expect(response.parsed_body.dig("data", "backup_codes").size).to eq(8)
    expect(response.headers["Cache-Control"]).to include("no-store")

    confirm(ROTP::TOTP.new(secret.delete(" ")).now)

    expect(response).to have_http_status(:no_content)
    expect(Identity::UserTwoFactor.enabled?(user.id)).to be(true)
  end

  it "con la contraseña equivocada no genera nada" do
    start("otra clave distinta")

    expect(outcome).to eq([ 422, "auth.password_invalid" ])
  end

  it "confirmar sin haber iniciado y con un código erróneo responden 422", :aggregate_failures do
    confirm("123456")
    expect(outcome).to eq([ 422, "auth.totp_not_enrolled" ])

    start
    confirm("000000")
    expect(outcome).to eq([ 422, "auth.totp_invalid" ])
  end

  it "con 2FA activo responde 409 y no cambia el secreto" do
    enable_two_factor(user)

    start

    expect(outcome).to eq([ 409, "auth.totp_already_enabled" ])
  end

  it "sin sesión responde 401" do
    post "/api/v1/auth/totp", params: { password: "x" }, as: :json

    expect(response).to have_http_status(:unauthorized)
  end
end
