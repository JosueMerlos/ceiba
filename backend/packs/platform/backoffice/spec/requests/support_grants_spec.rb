require "rails_helper"

# The operator creates, hands off, lists and revokes support grants.
RSpec.describe "Grants de soporte en el back-office" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled, full_name: "Ada Operadora") }
  let!(:csrf) { sign_in_staff(staff) }
  let(:organization) { new_support_organization[:organization] }
  let(:base) { "/api/v1/platform" }

  def data = response.parsed_body["data"]

  def operator_write(verb, path, body = {}, token: csrf)
    host!(StaffAuthenticationHelpers::HOST)
    public_send(verb, "#{base}/#{path}", params: body, headers: staff_headers(token), as: :json)
  end

  def operator_get(path, params = {})
    host!(StaffAuthenticationHelpers::HOST)
    get "#{base}/#{path}", params:
  end

  def request_grant(**overrides)
    operator_write(:post, "organizations/#{organization.id}/support_grants",
                   { reason: "El negocio pide revisar su agenda", duration_minutes: 60 }.merge(overrides))
  end

  it "crea un grant que vence a los 60 minutos y lo audita" do
    request_grant

    expect(response).to have_http_status(:created)
    expect(Time.zone.parse(data["expires_at"])).to eq(Time.current + 60.minutes)
    expect(platform_audit("support.grant_created").sole)
      .to include("staff_id" => staff.id, "organization_id" => organization.id, "grant_id" => data["id"])
  end

  [ { reason: "a" * 19 }, { duration_minutes: 45 }, { duration_minutes: "60" } ].each do |overrides|
    it "rechaza #{overrides.inspect.truncate(40)} sin crear nada" do
      request_grant(**overrides)

      expect(response.status).to be_in([ 400, 422 ])
      expect(Backoffice::AccessGrant.count).to eq(0)
    end
  end

  it "no abre soporte a una organización suspendida" do
    Tenancy::ChangeOrganizationStatus.suspend(organization_id: organization.id, reason: "Fin del piloto")

    request_grant

    expect(response).to have_http_status(:conflict)
    expect(response.parsed_body["code"]).to eq("platform.organization_suspended")
  end

  describe "traspaso" do
    before { request_grant }

    let(:grant_id) { Backoffice::AccessGrant.sole.id }

    it "da un código de 60 segundos con la dirección del panel en el fragmento, sin guardarlo en claro" do
      operator_write(:post, "support_grants/#{grant_id}/handoff")

      token = data["handoff_token"]
      expect(data["url"]).to eq("#{Rails.configuration.x.auth.allowed_origins.first}/soporte##{token}")
      expect(Time.zone.parse(data["expires_at"])).to eq(Time.current + 60.seconds)
      expect(Backoffice::SupportSession.sole.code_digest).to eq(OpenSSL::Digest::SHA256.hexdigest(token))
    end

    it "no existe para otro operador, ni con el grant revocado o vencido", :aggregate_failures do
      other_browser = open_session
      other_csrf = sign_in_staff(create(:platform_staff, :enrolled), browser: other_browser)
      other_browser.post "#{base}/support_grants/#{grant_id}/handoff", headers: staff_headers(other_csrf), as: :json
      expect(other_browser.response).to have_http_status(:not_found)

      Backoffice::AccessGrant.where(id: grant_id).update_all(revoked_at: Time.current)
      operator_write(:post, "support_grants/#{grant_id}/handoff")
      expect(response).to have_http_status(:not_found)
      Backoffice::AccessGrant.where(id: grant_id).update_all(revoked_at: nil)

      travel 61.minutes
      staff_csrf = sign_in_staff(staff)
      operator_write(:post, "support_grants/#{grant_id}/handoff", {}, token: staff_csrf)
      expect(response).to have_http_status(:not_found)
      expect(Backoffice::SupportSession.count).to eq(0)
    end
  end

  describe "historial y revocación" do
    it "lista quién, motivo, duración, estado y pantallas vistas distintas, con consultas constantes", :aggregate_failures do
      support = enter_support(self, csrf, organization.id)
      2.times { support.browser.get "/api/v1/organizations", headers: support.headers }
      support.browser.get "/api/v1/organizations/#{organization.id}/companies", headers: support.headers
      travel 1.minute
      request_grant

      operator_get("organizations/#{organization.id}/support_grants")

      expect(data.last).to include("id" => support.grant_id, "operator" => "Ada Operadora", "status" => "active",
                                   "duration_minutes" => 60, "screens_viewed" => 2, "mine" => true)
      expect(data.first["screens_viewed"]).to eq(0)
    end

    it "el número de consultas no crece con el número de grants" do
      count = lambda do
        queries = 0
        counter = ->(*, payload) { queries += 1 unless %w[SCHEMA TRANSACTION].include?(payload[:name]) }
        ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { operator_get("organizations/#{organization.id}/support_grants") }
        queries
      end
      request_grant
      one = count.call
      3.times { request_grant }

      expect(count.call).to eq(one)
    end

    it "revocar corta la sesión abierta, queda auditado y repetirlo no cambia nada", :aggregate_failures do
      support = enter_support(self, csrf, organization.id)

      2.times { operator_write(:delete, "support_grants/#{support.grant_id}") }
      support.browser.get "/api/v1/organizations", headers: support.headers

      expect(support.browser.response.parsed_body["code"]).to eq("platform.support_grant_expired")
      expect(platform_audit("support.grant_revoked").size).to eq(1)
    end
  end
end
