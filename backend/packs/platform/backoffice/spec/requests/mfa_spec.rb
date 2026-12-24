require "rails_helper"

RSpec.describe "POST /api/v1/platform/auth/mfa" do
  # 10 s into a 30 s step, so the steps do not change under the examples.
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }
  let(:session_cookie) { StaffAuthenticationHelpers::COOKIE }

  def backup_code_for(staff, code = "ABCDE23456")
    Backoffice::BackupCode.create!(staff:, code_digest: Identity::BackupCodes.digest(code))
    code
  end

  def get_session = get("/api/v1/platform/auth/session")

  it "con el TOTP correcto rota el token y entra", :aggregate_failures do
    csrf = start_staff_sign_in(staff)
    pending_token = cookies[session_cookie]

    staff_post("mfa", { totp_code: totp_code(staff) }, csrf:)

    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("data", "staff")).to eq("id" => staff.id, "email" => staff.email, "full_name" => staff.full_name)
    expect(cookies[session_cookie]).not_to eq(pending_token)
    expect(Backoffice::Session.find_pending(pending_token)).to be_nil
    get_session
    expect(response).to have_http_status(:ok)
  end

  it "rechaza en otro login el TOTP ya usado" do
    sign_in_staff(staff)
    csrf = start_staff_sign_in(staff)

    staff_post("mfa", { totp_code: totp_code(staff) }, csrf:)

    expect([ response.status, response.parsed_body["code"] ]).to eq([ 422, "platform.mfa_code_invalid" ])
  end

  it "un código de respaldo entra una vez y la segunda se rechaza" do
    code = backup_code_for(staff)
    staff_post("mfa", { backup_code: "abcde-23456" }, csrf: start_staff_sign_in(staff))
    expect(response).to have_http_status(:ok)

    staff_post("mfa", { backup_code: code }, csrf: start_staff_sign_in(staff))

    expect(response).to have_http_status(:unprocessable_content)
  end

  it "un código malo deja la sesión pendiente y lo audita; el reintento funciona" do
    csrf = start_staff_sign_in(staff)

    staff_post("mfa", { totp_code: "000000" }, csrf:)
    expect(response).to have_http_status(:unprocessable_content)
    expect(ApplicationRecord.connection.select_values("SELECT action FROM platform_audit_events")).to include("staff.mfa_failed")

    staff_post("mfa", { totp_code: totp_code(staff) }, csrf:)
    expect(response).to have_http_status(:ok)
  end

  it "exige exactamente uno de los dos códigos, y como texto" do
    csrf = start_staff_sign_in(staff)

    statuses = [ {}, { totp_code: "123456", backup_code: "ABCDE23456" }, { totp_code: { "a" => "1" } }, { totp_code: 123_456 } ].map do |params|
      staff_post("mfa", params, csrf:)
      response.status
    end

    expect(statuses).to eq([ 400, 400, 400, 400 ])
  end

  it "con la activación sin confirmar, ni un TOTP correcto ni un código de respaldo dejan entrar" do
    unconfirmed = create(:platform_staff, totp_secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP")
    code = backup_code_for(unconfirmed)
    csrf = start_staff_sign_in(unconfirmed)

    statuses = [ { totp_code: totp_code(unconfirmed) }, { backup_code: code } ].map do |params|
      staff_post("mfa", params, csrf:)
      response.status
    end

    expect(statuses).to eq([ 422, 422 ])
    expect(Backoffice::Session.where.not(mfa_verified_at: nil)).to be_empty
    expect(Backoffice::Session.find_pending(cookies[session_cookie])).to be_present
  end

  it "si otra petición gasta la pendiente a mitad de camino responde el 404 uniforme" do
    csrf = start_staff_sign_in(staff)
    allow(Backoffice::VerifyMfa).to receive(:call).and_raise(Backoffice::PendingSessionSpent)

    staff_post("mfa", { totp_code: totp_code(staff) }, csrf:)

    expect([ response.status, response.parsed_body["code"] ]).to eq([ 404, "route.not_found" ])
  end

  it "con la pendiente vencida responde 404" do
    csrf = start_staff_sign_in(staff)
    travel 11.minutes

    staff_post("mfa", { totp_code: totp_code(staff) }, csrf:)

    expect([ response.status, response.parsed_body["code"] ]).to eq([ 404, "route.not_found" ])
  end

  it "sin CSRF, o con el del panel, responde 403" do
    panel_csrf = sign_in.csrf_token
    start_staff_sign_in(staff)

    statuses = [ nil, panel_csrf ].map do |csrf|
      staff_post("mfa", { totp_code: totp_code(staff) }, csrf:)
      [ response.status, response.parsed_body["code"] ]
    end

    expect(statuses).to eq([ [ 403, "auth.csrf_invalid" ] ] * 2)
  end

  it "no deja códigos, contraseña ni correo en el log" do
    io = StringIO.new
    logger = ActiveSupport::Logger.new(io)
    Rails.logger.broadcast_to(logger)
    code = backup_code_for(staff, "ZZZZZ99999")
    csrf = start_staff_sign_in(staff)
    used = totp_code(staff)

    staff_post("mfa", { backup_code: code }, csrf:)
    staff_post("mfa", { totp_code: used }, csrf:)

    Rails.logger.stop_broadcasting_to(logger)
    [ code, used, StaffAuthenticationHelpers::PASSWORD, staff.email, staff.totp_secret ].each do |secret|
      expect(io.string).not_to include(secret)
    end
  end
end
