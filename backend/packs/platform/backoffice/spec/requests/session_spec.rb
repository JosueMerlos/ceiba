require "rails_helper"

RSpec.describe "Sesión de un operador" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }
  let(:cookie) { StaffAuthenticationHelpers::COOKIE }

  def show
    host!(StaffAuthenticationHelpers::HOST)
    get "/api/v1/platform/auth/session"
  end

  def logout(csrf)
    host!(StaffAuthenticationHelpers::HOST)
    delete "/api/v1/platform/auth/logout", headers: staff_headers(csrf), as: :json
  end

  it "GET session devuelve al operador y su token CSRF" do
    csrf = sign_in_staff(staff)

    show

    expect(response.parsed_body["data"]).to include("csrf_token" => csrf, "staff" => include("email" => staff.email))
    expect(response.headers["Cache-Control"]).to include("no-store")
  end

  it "GET session con una sesión pendiente, o sin sesión, responde 404" do
    show
    without = response.status
    start_staff_sign_in(staff)
    show

    expect([ without, response.status ]).to eq([ 404, 404 ])
  end

  it "la sesión vence por inactividad" do
    sign_in_staff(staff)
    travel 31.minutes

    show

    expect(response).to have_http_status(:not_found)
  end

  it "logout revoca la sesión y borra la cookie" do
    csrf = sign_in_staff(staff)
    token = cookies[cookie]

    logout(csrf)

    expect(response).to have_http_status(:no_content)
    expect(cookies[cookie]).to be_blank
    expect(Backoffice::Session.find_full(token)).to be_nil
  end

  it "logout sin CSRF responde 403 y la sesión sigue" do
    sign_in_staff(staff)

    logout(nil)

    expect(response).to have_http_status(:forbidden)
    show
    expect(response).to have_http_status(:ok)
  end

  it "login, verificación y logout quedan auditados con la IP" do
    logout(sign_in_staff(staff))

    rows = ApplicationRecord.connection.select_all("SELECT action, staff_id, ip FROM platform_audit_events").to_a

    expect(rows.map { _1["action"] }).to contain_exactly("staff.login_succeeded", "staff.mfa_verified", "staff.logout")
    expect(rows.map { [ _1["staff_id"], _1["ip"].to_s ] }.uniq).to eq([ [ staff.id, "127.0.0.1" ] ])
  end
end
