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

  it "ningún GET del panel deja salir el teléfono ni el correo completos" do
    company = setup[:company]
    ids = { organization_id: organization.id, company_id: company.id, branch_id: setup[:branch].id, id: customer.id, customer_id: customer.id }
    paths = Rails.application.routes.routes.filter_map do |route|
      path = route.path.spec.to_s.sub("(.:format)", "")
      next unless route.verb == "GET" && path.start_with?("/api/v1/") && !path.start_with?("/api/v1/platform")

      path.gsub(/:(\w+)/) { ids.fetch(Regexp.last_match(1).to_sym, SecureRandom.uuid_v7) }
    end

    leaked = paths.select do |path|
      support.browser.get path, headers: support.headers
      support.browser.response.body.match?(/88772210|mariela/)
    end

    expect(paths.size).to be > 15
    expect(leaked).to eq([])
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
