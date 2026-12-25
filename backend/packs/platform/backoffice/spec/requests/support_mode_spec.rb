require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers -- every example needs the operator, the organization and the support session.

# The panel in support mode: read-only, only with the grant's cookie and header, and every read on record.
RSpec.describe "Panel en modo soporte" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }
  let!(:csrf) { sign_in_staff(staff) }
  let(:setup) { new_support_organization }
  let(:organization) { setup[:organization] }
  let(:company) { setup[:company] }
  let(:customers_path) { "/api/v1/organizations/#{organization.id}/companies/#{company.id}/branches/#{setup[:branch].id}/customers" }
  let(:support) { enter_support(self, csrf, organization.id) }
  let!(:customer) { create_in(organization, :customer, company:) }

  def answer = [ support.browser.response.status, support.browser.response.parsed_body["code"] ]

  def support_get(path = customers_path, headers: support.headers)
    support.browser.get path, headers:
  end

  it "lee y deja UN support.viewed con operador, grant, organización, plantilla de la ruta y request_id", :aggregate_failures do
    support_get

    expect(support.browser.response).to have_http_status(:ok)
    event = platform_audit("support.viewed").sole
    expect(event).to include("staff_id" => staff.id, "grant_id" => support.grant_id, "organization_id" => organization.id, "request_id" => be_present)
    expect(event["metadata"]["route"]).to eq("/api/v1/organizations/:organization_id/companies/:company_id/branches/:branch_id/customers")
  end

  it "con el grant, la seguridad por filas deja leer los clientes de esa organización y solo de esa" do
    other = new_support_organization
    create_in(other[:organization], :customer, company: other[:company])

    support_get

    expect(support.browser.response.parsed_body["data"].pluck("id")).to eq([ customer.id ])
  end

  it "no devuelve el motivo de una ausencia, por sucursal ni por empresa", :aggregate_failures do
    professional = create_in(organization, :professional, company:)
    create_in(organization, :professional_branch_assignment, professional:, branch: setup[:branch])
    create_in(organization, :time_off, professional:, reason: "Cirugía")
    root = "/api/v1/organizations/#{organization.id}/companies/#{company.id}/appointments"

    [ "#{root}/branches/#{setup[:branch].id}/professionals/#{professional.id}/time_offs", "#{root}/professionals/#{professional.id}/time_offs" ].each do |path|
      support_get(path)

      expect(support.browser.response).to have_http_status(:ok)
      expect(support.browser.response.parsed_body["data"].pluck("reason")).to eq([ nil ])
    end
  end

  it "sin grant, la sesión del back-office no abre el panel" do
    host!("www.example.com")
    get customers_path

    expect(response).to have_http_status(:unauthorized)
  end

  %i[post put patch delete].each do |verb|
    it "#{verb.upcase} responde support_read_only, con o sin CSRF, y ninguna fila cambia", :aggregate_failures do
      # Customers have no PUT route: a service override does.
      override = "/api/v1/organizations/#{organization.id}/companies/#{company.id}/appointments/branches/#{setup[:branch].id}/services/#{SecureRandom.uuid_v7}/override"
      path = { post: customers_path, put: override }.fetch(verb, "#{customers_path}/#{customer.id}")
      before = with_tenant(organization) { ::Customers::Customer.pluck(:id, :updated_at) }

      [ false, true ].each do |with_csrf|
        support.browser.public_send(verb, path, params: { full_name: "Otro", phone_e164: "+50577776666" }, headers: support.headers(csrf: with_csrf), as: :json)
        expect(answer).to eq([ 403, "platform.support_read_only" ])
      end

      expect(with_tenant(organization) { ::Customers::Customer.pluck(:id, :updated_at) }).to eq(before)
    end
  end

  describe "cada causa de corte responde lo mismo" do
    def expect_cut
      support_get
      expect(answer).to eq([ 403, "platform.support_grant_expired" ])
    end

    it "sin la cookie" do
      support.browser.cookies.delete(SupportHelpers::SUPPORT_COOKIE)
      expect_cut
    end

    it "con el header de otro grant" do
      other = create_grant(self, csrf, organization.id)
      support_get(headers: { SupportHelpers::SUPPORT_HEADER => other })
      expect(answer).to eq([ 403, "platform.support_grant_expired" ])
    end

    it "con el grant vencido a los 30 minutos" do
      short = enter_support(self, csrf, organization.id, minutes: 30)
      travel 30.minutes
      short.browser.get customers_path, headers: short.headers
      expect(short.browser.response.parsed_body["code"]).to eq("platform.support_grant_expired")
    end

    it "con el operador desactivado" do
      support
      Backoffice::Staff.where(id: staff.id).update_all(active: false)
      expect_cut
    end

    it "con la sesión del back-office cerrada" do
      support
      host!(StaffAuthenticationHelpers::HOST)
      delete "/api/v1/platform/auth/logout", headers: staff_headers(csrf)
      expect_cut
    end

    it "al cerrar una sesión del back-office que ya venció por inactividad" do
      support
      travel 31.minutes
      host!(StaffAuthenticationHelpers::HOST)
      delete "/api/v1/platform/auth/logout", headers: staff_headers(csrf)
      expect(response).to have_http_status(:not_found)
      expect_cut
    end

    it "al volver a entrar tras la inactividad y cerrar esa sesión nueva" do
      support
      travel 31.minutes
      new_csrf = sign_in_staff(staff)
      host!(StaffAuthenticationHelpers::HOST)
      delete "/api/v1/platform/auth/logout", headers: staff_headers(new_csrf)
      expect_cut
    end

    it "con solo la contraseña no se corta: salir sin segundo factor no toca el soporte" do
      support
      intruder = open_session
      start_staff_sign_in(staff, browser: intruder)
      intruder.host!(StaffAuthenticationHelpers::HOST)
      intruder.delete "/api/v1/platform/auth/logout", headers: staff_headers

      support_get
      expect(support.browser.response).to have_http_status(:ok)
    end
  end

  it "pasadas las 12 horas de la sesión del back-office, el grant vigente sigue" do
    csrf
    travel 11.hours
    late_csrf = sign_in_staff(staff)
    late = enter_support(self, late_csrf, organization.id, minutes: 240)
    travel 2.hours

    late.browser.get customers_path, headers: late.headers

    expect(late.browser.response).to have_http_status(:ok)
  end

  it "todas las causas de corte responden el mismo cuerpo" do
    bodies = []
    ask = lambda do |headers|
      support.browser.get customers_path, headers: headers
      bodies << support.browser.response.parsed_body.except("request_id", "instance")
    end
    ask.call(SupportHelpers::SUPPORT_HEADER => SecureRandom.uuid_v7)
    Backoffice::AccessGrant.where(id: support.grant_id).update_all(revoked_at: Time.current)
    ask.call(support.headers)
    support.browser.cookies.delete(SupportHelpers::SUPPORT_COOKIE)
    ask.call(support.headers)

    expect(bodies.uniq.size).to eq(1)
  end

  it "una sesión del back-office solo inactiva no corta el soporte" do
    support
    travel 40.minutes
    support_get

    expect(support.browser.response).to have_http_status(:ok)
  end

  it "con sesión normal del panel y un header que no vale, no se usa la sesión normal" do
    member = sign_in(browser: browser = open_session)
    with_tenant(organization) { Access::GrantRole.call(user: Identity::Principal::User.new(id: member.user.id, email: member.user.email, full_name: member.user.full_name), role_key: "org_owner", organization:) }

    browser.get customers_path, headers: { SupportHelpers::SUPPORT_HEADER => SecureRandom.uuid_v7 }

    expect(browser.response.parsed_body["code"]).to eq("platform.support_grant_expired")
  end

  it "sin el header, la cookie de soporte no autentica" do
    support_get(headers: {})

    expect(support.browser.response).to have_http_status(:unauthorized)
  end

  it "la cookie de soporte no sirve para el back-office ni para otra organización", :aggregate_failures do
    other = new_support_organization[:organization]
    support_get("/api/v1/organizations/#{other.id}/companies")
    expect(support.browser.response).to have_http_status(:not_found)

    support.browser.host!(StaffAuthenticationHelpers::HOST)
    support.browser.get "/api/v1/platform/organizations", headers: support.headers
    expect(support.browser.response).to have_http_status(:not_found)
  end

  it "/me responde en la organización del grant solo con permisos de lectura y sin recordar contexto", :aggregate_failures do
    support_get("/api/v1/me")

    data = support.browser.response.parsed_body["data"]
    expect(data.dig("context", "organization", "id")).to eq(organization.id)
    expect(data["permissions"]).to all(end_with(".read")).and be_present
    expect(support.browser.response.headers["Set-Cookie"].to_s).not_to include("ceiba_context")
  end

  it "con la organización suspendida a mitad del soporte, también /me responde 403", :aggregate_failures do
    support
    Tenancy::ChangeOrganizationStatus.suspend(organization_id: organization.id, reason: "Fin del piloto")

    support_get("/api/v1/me")
    expect(answer).to eq([ 403, "access.organization_suspended" ])
    support_get
    expect(answer).to eq([ 403, "access.organization_suspended" ])
  end

  it "la sesión del panel no se ofrece en soporte" do
    support_get("/api/v1/auth/session")

    expect(support.browser.response).to have_http_status(:unauthorized)
  end

  it "si falla la auditoría, 500 sin datos" do
    support
    allow(Audit).to receive(:record_platform).and_raise(ActiveRecord::StatementInvalid, "audit down")

    support_get

    expect(support.browser.response).to have_http_status(:internal_server_error)
    expect(support.browser.response.body).not_to include(customer.full_name)
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
