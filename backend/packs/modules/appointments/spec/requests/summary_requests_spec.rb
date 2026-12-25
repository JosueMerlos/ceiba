require "rails_helper"

# The business overview. The reach comes only from the route and from the branches where the caller may count appointments.
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe "Resumen de citas" do
  include ActiveSupport::Testing::TimeHelpers

  let(:world) { build_access_world }
  let(:branch_a3) { create_in(world.organization, :branch, company: world.company_a, name: "Zona tres") }
  let(:base) { "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/appointments" }
  let(:professional) { create_in(world.organization, :professional, company: world.company_a) }
  let(:customer) do
    create_in(world.organization, :customer, company: world.company_a, full_name: "Mariela Ruiz", phone_e164: "+50588772210", email: "mariela@correo.com")
  end
  let(:haircut) { create_in(world.organization, :service, company: world.company_a, price_minor: 15_000) }

  before do
    travel_to Time.utc(2026, 11, 20, 18)
    with_tenant(world.organization) { [ world.company_a, world.company_b ].each { Modules::Enable.call(company: it, key: "appointments") } }
    [ world.branch_a1, world.branch_a2, branch_a3 ].each do |branch|
      create_in(world.organization, :professional_branch_assignment, professional:, branch:)
    end
  end

  after { travel_back }

  def manager_of(*branches, user: create(:user))
    branches.each { user_with_role("branch_manager", world, branch: it, user:) }
    user
  end

  def book(branch, day:, hour: 15, status: "completed", **attributes)
    start = Time.utc(2026, 11, day, hour)
    appointment = create_in(world.organization, :appointment, professional:, customer:, branch:, starts_at: start, ends_at: start + 30.minutes, status:, **attributes)
    create_in(world.organization, :appointment_service, appointment:, service: haircut, price_minor: 15_000)
    appointment
  end

  def get_summary(user, branch: nil, **params)
    headers = sign_in(user).csrf_headers
    get(branch ? "#{base}/branches/#{branch.id}/summary" : "#{base}/summary", params:, headers:)
    response.parsed_body["data"]
  end

  def seed_two_branches
    book(world.branch_a1, day: 3)
    book(world.branch_a2, day: 4)
    book(world.branch_a2, day: 5)
  end

  it "una clave de API, aun con permiso de lectura de citas, no entra en ninguna de las dos rutas", :aggregate_failures do
    token = Access::ApiKeys::Token.generate
    create_in(world.organization, :api_key, token_digest: token.digest, prefix: token.prefix)
    headers = { "Authorization" => "Bearer #{token.token}" }

    [ "#{base}/summary", "#{base}/branches/#{world.branch_a1.id}/summary" ].each do |path|
      get(path, headers:)

      expect(response).to have_http_status(:forbidden)
      expect(response.parsed_body["code"]).to eq("api_key.not_allowed")
    end
  end

  describe "alcance por sucursal" do
    before { seed_two_branches }

    it "un gerente de sucursal ve solo la suya, también en la ruta de la empresa, y la ajena es 404", :aggregate_failures do
      manager = manager_of(world.branch_a1)

      expect(get_summary(manager, branch: world.branch_a1).dig("figures", "attended")).to eq(1)
      data = get_summary(manager)
      expect(data.dig("figures", "attended")).to eq(1)
      expect(data.dig("scope", "branches").pluck("id")).to eq([ world.branch_a1.id ])
      expect(data.dig("scope", "branch", "id")).to eq(world.branch_a1.id)
      get_summary(manager, branch: world.branch_a2)
      expect(response).to have_http_status(:not_found)
    end

    it "un org_admin ve el consolidado", :aggregate_failures do
      data = get_summary(user_with_role("org_admin", world))

      expect(data.dig("figures", "attended")).to eq(3)
      expect(data.dig("scope", "branch")).to be_nil
      expect(data["branch_ranking"].pluck("attended")).to eq([ 2, 1, 0 ])
    end

    it "un gerente de dos sucursales ve en «todas» solo esas dos" do
      book(branch_a3, day: 6)

      data = get_summary(manager_of(world.branch_a1, branch_a3))

      expect(data.dig("figures", "attended")).to eq(2)
    end

    it "con gerencia en una sucursal y recepción en otra, no ve la de recepción", :aggregate_failures do
      user = manager_of(world.branch_a1)
      user_with_role("receptionist", world, branch: world.branch_a2, user:)

      expect(get_summary(user).dig("figures", "attended")).to eq(1)
      get_summary(user, branch: world.branch_a2)
      expect(response).to have_http_status(:forbidden)
    end

    it "ningún parámetro amplía el alcance" do
      data = get_summary(manager_of(world.branch_a1), branch_id: world.branch_a2.id, company_id: world.company_b.id, scope: "all")

      expect(data.dig("figures", "attended")).to eq(1)
    end

    it "la respuesta no lleva ningún dato del cliente" do
      get_summary(user_with_role("org_admin", world))

      expect(response.body).not_to include(customer.id, "Mariela", "88772210", "mariela@correo.com")
    end

    it "los ingresos son un entero en la moneda de la empresa" do
      data = get_summary(user_with_role("org_admin", world))

      expect(data.dig("figures", "revenue")).to eq("amount_minor" => 45_000, "currency" => "NIO")
    end
  end

  describe "quién no entra" do
    it "recepción y profesional reciben 403", :aggregate_failures do
      %w[receptionist professional].each do |role|
        get_summary(user_with_role(role, world, branch: world.branch_a1), branch: world.branch_a1)
        expect(response).to have_http_status(:forbidden)
        get_summary(user_with_role(role, world, branch: world.branch_a1))
        expect(response).to have_http_status(:forbidden)
      end
    end

    it "sin sesión es 401" do
      get "#{base}/summary"

      expect(response).to have_http_status(:unauthorized)
    end

    it "quien es de otra organización recibe 404" do
      foreign = build_access_world
      get_summary(user_with_role("org_owner", foreign))

      expect(response).to have_http_status(:not_found)
    end

    it "con el módulo apagado es 404" do
      with_tenant(world.organization) { Modules::Disable.call(company: world.company_a, key: "appointments") }

      get_summary(user_with_role("org_admin", world))

      expect(response).to have_http_status(:not_found)
    end

    it "un operador en modo soporte no ve el resumen ni los ingresos" do
      staff = create(:platform_staff, :enrolled)
      support = enter_support(self, sign_in_staff(staff), world.organization.id)

      support.browser.get "#{base}/summary", headers: support.headers

      expect(support.browser.response).to have_http_status(:forbidden)
    end
  end

  describe "periodo" do
    let(:admin) { user_with_role("org_admin", world) }

    it "por defecto es el mes en curso y admite trimestre de cualquier día", :aggregate_failures do
      expect(get_summary(admin)["period"]).to include("unit" => "month", "from" => "2026-11-01", "to" => "2026-11-30", "in_progress" => true)
      expect(get_summary(admin, period: "quarter", date: "2026-08-15")["period"]).to include("from" => "2026-07-01", "in_progress" => false)
    end

    it "rechaza valores inválidos, repetidos, futuros o anteriores a 2000", :aggregate_failures do
      [ "period=week", "date=2026-13-01", "date=ayer", "period=month&period=year", "date=2026-11-01&date=2026-10-01",
        "date=2026-12-01", "date=1999-12-31" ].each do |query|
        headers = sign_in(admin).csrf_headers
        get("#{base}/summary?#{query}", headers:)
        expect(response).to have_http_status(:bad_request), query
      end
    end

    it "una empresa sin sucursales responde ceros al dueño" do
      empty = create_in(world.organization, :company)
      with_tenant(world.organization) { Modules::Enable.call(company: empty, key: "appointments") }
      headers = sign_in(user_with_role("org_owner", world)).csrf_headers

      get("/api/v1/organizations/#{world.organization.id}/companies/#{empty.id}/appointments/summary", headers:)

      expect(response.parsed_body.dig("data", "figures", "attended")).to eq(0)
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
