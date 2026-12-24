require "rails_helper"

# Redeeming the handoff and closing the support session from the panel host.
RSpec.describe "Sesión de soporte" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }
  let!(:csrf) { sign_in_staff(staff) }
  let(:organization) { new_support_organization[:organization] }
  let(:grant_id) { create_grant(self, csrf, organization.id) }
  let(:browser) { open_session }

  def body_of(browser) = [ browser.response.status, browser.response.parsed_body.except("request_id", "instance") ]

  it "canjea el código por una cookie de soporte sin sesión previa", :aggregate_failures do
    redeem(browser, handoff_token(self, csrf, grant_id))

    expect(browser.response).to have_http_status(:created)
    expect(browser.response.parsed_body["data"]).to include("grant_id" => grant_id, "csrf_token" => be_present)
    expect(browser.response.parsed_body.dig("data", "organization")).to eq("id" => organization.id, "name" => organization.name)
    expect(browser.cookies[SupportHelpers::SUPPORT_COOKIE]).to be_present
  end

  it "un código usado, vencido o inventado da el mismo 404" do
    used = handoff_token(self, csrf, grant_id)
    redeem(browser, used)
    answers = []
    other = open_session
    redeem(other, used)
    answers << body_of(other)
    stale = handoff_token(self, csrf, grant_id)
    travel 61.seconds
    redeem(other, stale)
    answers << body_of(other)
    redeem(other, "inventado")
    answers << body_of(other)

    expect(answers.uniq.size).to eq(1)
    expect(answers.first.first).to eq(404)
  end

  it "desde otro origen se rechaza" do
    browser.host!("www.example.com")
    browser.post "/api/v1/support/session", params: { handoff_token: handoff_token(self, csrf, grant_id) },
                                            headers: { "Origin" => "http://evil.example.com" }, as: :json

    expect(browser.response).to have_http_status(:forbidden)
  end

  it "el código y el token no aparecen en la auditoría ni en el log" do
    log = StringIO.new
    logger = ActiveSupport::Logger.new(log)
    Rails.logger.broadcast_to(logger)
    token = handoff_token(self, csrf, grant_id)
    redeem(browser, token)

    cookie = browser.cookies[SupportHelpers::SUPPORT_COOKIE]
    written = log.string + ApplicationRecord.connection.select_values("SELECT metadata::text FROM platform_audit_events").join
    expect([ cookie.present?, written.include?(token), written.include?(cookie) ]).to eq([ true, false, false ])
  ensure
    Rails.logger.stop_broadcasting_to(logger)
  end

  it "salir del soporte exige CSRF y después revoca el grant y la sesión", :aggregate_failures do
    support = enter_support(self, csrf, organization.id)

    support.browser.delete "/api/v1/support/session", headers: support.headers
    expect(support.browser.response).to have_http_status(:forbidden)

    support.browser.delete "/api/v1/support/session", headers: support.headers(csrf: true)
    expect(support.browser.response).to have_http_status(:no_content)
    expect(Backoffice::AccessGrant.find(support.grant_id).revoked_at).to be_present
    expect(platform_audit("support.grant_revoked").size).to eq(1)
  end

  it "GET de la sesión exige el header y no cuenta como pantalla vista", :aggregate_failures do
    support = enter_support(self, csrf, organization.id)

    support.browser.get "/api/v1/support/session", headers: support.headers
    expect(support.browser.response.parsed_body["data"]).to include("grant_id" => support.grant_id, "reason" => "El negocio pide revisar su agenda")
    expect(platform_audit("support.viewed")).to be_empty

    support.browser.get "/api/v1/support/session"
    expect(support.browser.response.status).to be_in([ 401, 403 ])
  end
end
