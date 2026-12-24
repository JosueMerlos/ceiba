require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers -- every example needs the operator, the organization and the support session.

# In support mode a customer's phone and email leave masked, from every endpoint of the panel.
RSpec.describe "Clientes enmascarados en soporte" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }
  let!(:csrf) { sign_in_staff(staff) }
  let(:setup) { new_support_organization }
  let(:organization) { setup[:organization] }
  let(:base) { "/api/v1/organizations/#{organization.id}/companies/#{setup[:company].id}/branches/#{setup[:branch].id}/customers" }
  let!(:customer) { create_in(organization, :customer, company: setup[:company], phone_e164: "+50588772210", email: "mariela@correo.com") }
  let!(:short) { create_in(organization, :customer, company: setup[:company], phone_e164: "+50588770001", email: "a@b.co") }
  let(:support) { enter_support(self, csrf, organization.id) }

  def data = support.browser.response.parsed_body["data"]

  it "listado y ficha salen enmascarados y el valor completo no aparece en ninguna parte", :aggregate_failures do
    support.browser.get base, headers: support.headers
    listed = data.index_by { it["id"] }
    support.browser.get "#{base}/#{customer.id}", headers: support.headers
    shown = data

    expect(listed[customer.id].values_at("phone_e164", "email")).to eq([ "•••• 2210", "m•••@correo.com" ])
    expect(shown.values_at("phone_e164", "email")).to eq([ "•••• 2210", "m•••@correo.com" ])
    expect(listed[short.id]["email"]).to eq("•••@b.co")
    expect(support.browser.response.body).not_to include("88772210", "mariela")
  end

  it "las notas del cliente, texto libre sobre la persona, no salen en soporte" do
    with_tenant(organization) { customer.update!(notes: "Alérgica a la penicilina") }

    support.browser.get "#{base}/#{customer.id}", headers: support.headers

    expect(data["notes"]).to be_nil
  end

  it "rechaza buscar por teléfono, que confirmaría un número sin dejarlo en la auditoría" do
    support.browser.get base, params: { phone: "+50588772210" }, headers: support.headers

    expect(support.browser.response).to have_http_status(:bad_request)
  end

  it "un correo que no existe sigue siendo nulo" do
    without = create_in(organization, :customer, company: setup[:company], email: nil)

    support.browser.get "#{base}/#{without.id}", headers: support.headers

    expect(data["email"]).to be_nil
  end

  it "la recepción del negocio los ve completos" do
    world = build_access_world
    owner = create_in(world.organization, :customer, company: world.company_a, phone_e164: "+50588772210")
    browser = open_session
    sign_in(user_with_role("receptionist", world, branch: world.branch_a1), browser:)

    browser.get "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/branches/#{world.branch_a1.id}/customers/#{owner.id}"

    expect(browser.response.parsed_body.dig("data", "phone_e164")).to eq("+50588772210")
  end

  it "ningún GET del panel deja salir el teléfono ni el correo completos" do # rubocop:disable RSpec/ExampleLength
    company = setup[:company]
    branch = setup[:branch]
    professional = create_in(organization, :professional, company:)
    service = create_in(organization, :service, company:)
    appointment = create_in(organization, :appointment, professional:, branch:, customer:, starts_at: Time.utc(2026, 1, 15, 15))
    create_in(organization, :appointment_service, appointment:, service:)
    ids = { organization_id: organization.id, company_id: company.id, branch_id: branch.id, id: customer.id, customer_id: customer.id,
            appointment_id: appointment.id, professional_id: professional.id, service_id: service.id }
    query = { from: "2026-01-15", to: "2026-01-16" }
    appointments = "/api/v1/organizations/:organization_id/companies/:company_id/appointments"
    # Why a route cannot answer 200 here: what support may not read, or an id with nothing behind it.
    not_read = {
      "401 /api/v1/auth/session" => "no hay sesión del panel en soporte",
      "401 /api/v1/organizations/:organization_id/api_keys" => "soporte nunca ve las claves de API",
      "403 /api/v1/invitations/:token" => "una invitación nunca se alcanza desde soporte",
      "403 /api/v1/organizations/:organization_id/companies/:company_id/branding" => "la marca exige permiso de edición",
      "403 #{appointments}/branches/:branch_id/appointments/:appointment_id" => "el detalle lleva las notas: exige editar la cita",
      "403 #{appointments}/branches/:branch_id/availability" => "consultar huecos exige crear citas",
      "403 #{appointments}/summary" => "el resumen lleva ingresos: exige contar citas, que soporte no puede",
      "403 #{appointments}/branches/:branch_id/summary" => "el resumen lleva ingresos: exige contar citas, que soporte no puede",
      "404 #{appointments}/branches/:branch_id/professionals/:professional_id/schedule" => "profesional sin asignar a la sucursal",
      "404 #{appointments}/branches/:branch_id/professionals/:professional_id/time_offs" => "profesional sin asignar a la sucursal",
      "404 #{appointments}/branches/:branch_id/resources/:resource_id" => "sin recurso sembrado",
      "404 #{appointments}/branches/:branch_id/resources/:resource_id/schedule" => "sin recurso sembrado",
      "404 #{appointments}/branches/:branch_id/resources/:resource_id/time_offs" => "sin recurso sembrado",
      "404 #{appointments}/services/:id" => "el id genérico es el del cliente",
      "404 /api/v1/organizations/:organization_id/companies/:company_id/branches/:branch_id/imports/:import_id" => "sin importación sembrada",
      "404 /api/v1/organizations/:organization_id/companies/:company_id/branches/:branch_id/imports/:import_id/rows" => "sin importación sembrada"
    }
    routes = Rails.application.routes.routes.filter_map do |route|
      path = route.path.spec.to_s.sub("(.:format)", "")
      path if route.verb == "GET" && path.start_with?("/api/v1/") && !path.start_with?("/api/v1/platform")
    end

    unanswered = []
    leaked = routes.select do |template|
      path = template.gsub(/:(\w+)/) { ids.fetch(Regexp.last_match(1).to_sym) { SecureRandom.uuid_v7 } }
      path = path.sub("/organizations/#{customer.id}", "/organizations/#{organization.id}").sub("/companies/#{customer.id}", "/companies/#{company.id}").sub(%r{/branches/#{customer.id}\z}, "/branches/#{branch.id}")
      support.browser.get path, params: query, headers: support.headers
      body = support.browser.response.body
      unanswered << "#{support.browser.response.status} #{template}" unless support.browser.response.status == 200
      body.gsub(/\D/, "").include?("88772210") || body.include?("mariela")
    end

    expect(leaked).to eq([])
    expect(unanswered.sort).to eq(not_read.keys.sort)
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
