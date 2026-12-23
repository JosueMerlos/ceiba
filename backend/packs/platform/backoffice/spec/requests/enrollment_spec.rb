require "rails_helper"

RSpec.describe "Activación del 2FA de un operador" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff) }
  let!(:csrf) { start_staff_sign_in(staff) }

  def enroll
    staff_post("mfa/enrollment", csrf:)
    response.parsed_body["data"]
  end

  def confirm(code, token: csrf) = staff_post("mfa/enrollment/confirmation", { totp_code: code }, csrf: token)

  def code_for(secret) = ROTP::TOTP.new(secret).at(Time.current)

  it "entrega el QR, la clave y 8 códigos de respaldo, y guarda solo sus digests", :aggregate_failures do
    data = enroll

    expect(response).to have_http_status(:ok)
    expect(data["qr_svg"]).to include("<svg")
    expect(data["secret_key"]).to eq(staff.reload.totp_secret)
    expect(data["backup_codes"]).to all(match(/\A\w{5}-\w{5}\z/))
    expect(data["backup_codes"].size).to eq(8)
    expect(Backoffice::BackupCode.where(staff:).pluck(:code_digest))
      .to match_array(data["backup_codes"].map { Identity::BackupCodes.digest(_1) })
    expect(staff.totp_enabled_at).to be_nil
  end

  it "confirmar con un código correcto activa el 2FA y entra con un token nuevo", :aggregate_failures do
    secret = enroll["secret_key"]
    pending_token = cookies[StaffAuthenticationHelpers::COOKIE]

    confirm(code_for(secret))

    expect(response).to have_http_status(:ok)
    expect(staff.reload).to be_totp_enabled
    expect(Backoffice::Session.find_full(cookies[StaffAuthenticationHelpers::COOKIE])).to be_present
    expect(Backoffice::Session.find_pending(pending_token)).to be_nil
    expect(ApplicationRecord.connection.select_values("SELECT action FROM platform_audit_events")).to include("staff.mfa_enabled")
  end

  it "el código que confirmó no sirve para entrar enseguida" do
    secret = enroll["secret_key"]
    confirm(code_for(secret))

    staff_post("mfa", { totp_code: code_for(secret) }, csrf: start_staff_sign_in(staff))

    expect(response).to have_http_status(:unprocessable_content)
  end

  it "un código malo no activa nada" do
    enroll

    confirm("000000")

    expect(response).to have_http_status(:unprocessable_content)
    expect(staff.reload).not_to be_totp_enabled
  end

  it "confirmar sin haber pedido la activación responde 422" do
    confirm("123456")

    expect(response).to have_http_status(:unprocessable_content)
  end

  it "volver a pedir la activación invalida el secreto y los códigos anteriores" do
    first = enroll
    second = enroll

    expect(second["secret_key"]).not_to eq(first["secret_key"])
    expect(Backoffice::BackupCode.where(staff:).pluck(:code_digest))
      .to match_array(second["backup_codes"].map { Identity::BackupCodes.digest(_1) })
    confirm(code_for(first["secret_key"]))
    expect(response).to have_http_status(:unprocessable_content)
  end

  it "con el 2FA activo, no se puede pedir ni confirmar otra activación" do
    enrolled = create(:platform_staff, :enrolled)
    token = start_staff_sign_in(enrolled)
    secret = enrolled.totp_secret

    staff_post("mfa/enrollment", csrf: token)
    first = [ response.status, response.parsed_body["code"] ]
    confirm(code_for(secret), token:)

    expect([ first, [ response.status, response.parsed_body["code"] ] ]).to eq([ [ 409, "platform.mfa_already_enabled" ] ] * 2)
    expect(enrolled.reload.totp_secret).to eq(secret)
  end
end
