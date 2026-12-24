# Support mode over HTTP: an operator creates a grant on the back-office host and redeems its handoff on the panel host, in
# a separate browser.
module SupportHelpers
  SUPPORT_HEADER = "X-Ceiba-Support-Grant".freeze
  SUPPORT_COOKIE = "ceiba_support_session".freeze

  Support = Data.define(:grant_id, :browser, :csrf_token, :organization_id) do
    def headers(csrf: false) = { SUPPORT_HEADER => grant_id, "X-CSRF-Token" => (csrf_token if csrf) }.compact
  end

  def new_support_organization
    organization = create(:organization)
    company = create_in(organization, :company)
    branch = create_in(organization, :branch, company:)
    with_tenant(organization) { Modules::Enable.call(company:, key: "appointments") }
    { organization:, company:, branch: }
  end

  def create_grant(staff_browser, csrf, organization_id, minutes: 60)
    staff_browser.host!(StaffAuthenticationHelpers::HOST)
    staff_browser.post "/api/v1/platform/organizations/#{organization_id}/support_grants",
                       params: { reason: "El negocio pide revisar su agenda", duration_minutes: minutes }, headers: staff_headers(csrf), as: :json
    raise "grant falló: #{staff_browser.response.status} #{staff_browser.response.body}" unless staff_browser.response.status == 201

    staff_browser.response.parsed_body.dig("data", "id")
  end

  def handoff_token(staff_browser, csrf, grant_id)
    staff_browser.host!(StaffAuthenticationHelpers::HOST)
    staff_browser.post "/api/v1/platform/support_grants/#{grant_id}/handoff", headers: staff_headers(csrf), as: :json
    staff_browser.response.parsed_body.dig("data", "handoff_token")
  end

  def redeem(browser, token)
    browser.host!("www.example.com")
    browser.post "/api/v1/support/session", params: { handoff_token: token }, as: :json
  end

  def enter_support(staff_browser, csrf, organization_id, minutes: 60)
    grant_id = create_grant(staff_browser, csrf, organization_id, minutes:)
    browser = open_session
    redeem(browser, handoff_token(staff_browser, csrf, grant_id))
    raise "canje falló: #{browser.response.status} #{browser.response.body}" unless browser.response.status == 201

    Support.new(grant_id:, browser:, csrf_token: browser.response.parsed_body.dig("data", "csrf_token"), organization_id:)
  end

  def platform_audit(action)
    ApplicationRecord.connection.select_all(
      "SELECT staff_id, organization_id, grant_id, request_id, metadata FROM platform_audit_events WHERE action = #{ApplicationRecord.connection.quote(action)} ORDER BY created_at"
    ).map { |row| row.merge("metadata" => JSON.parse(row["metadata"])) }
  end
end

RSpec.configure { |config| config.include SupportHelpers, type: :request }
