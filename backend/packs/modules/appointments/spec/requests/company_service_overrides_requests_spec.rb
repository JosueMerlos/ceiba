require "rails_helper"

# GET .../companies/:company_id/appointments/service_overrides: every override the principal can already read, walked page
# by page. The result must equal the union of the per-branch endpoints, so access is never widened.
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe "Overrides de servicio de toda la empresa: peticiones" do
  let(:world) { build_access_world }
  let(:manager) { sign_in(user_with_role("company_manager", world, company: world.company_a)) }
  let(:service) { create_in(world.organization, :service, company: world.company_a, name: "Corte") }
  let(:other_service) { create_in(world.organization, :service, company: world.company_a, name: "Barba") }
  let(:branch_a3) { create_in(world.organization, :branch, company: world.company_a) }

  before do
    with_tenant(world.organization) do
      [ world.company_a, world.company_b ].each { |company| Modules::Enable.call(company:, key: "appointments") }
    end
  end

  def index_path(company: world.company_a)
    "/api/v1/organizations/#{world.organization.id}/companies/#{company.id}/appointments/service_overrides"
  end

  def index(query = {}, session: manager, company: world.company_a)
    get index_path(company:), params: query, headers: session.csrf_headers
  end

  def override_in(service, branch, **attributes) = create_in(world.organization, :branch_service_override, service:, branch:, **attributes)

  def ids = response.parsed_body["data"].pluck("id")

  it "recorre todas las páginas sin perder ni repetir overrides" do
    overrides = [
      override_in(service, world.branch_a1, duration_minutes: 45),
      override_in(service, world.branch_a2, price_minor: 30_000),
      override_in(other_service, branch_a3, duration_minutes: 15)
    ]

    collected = []
    index({ limit: 2 })
    collected.concat(ids)
    index({ limit: 2, after: response.parsed_body.dig("page", "next_cursor") })
    collected.concat(ids)

    expect(collected).to match_array(overrides.map(&:id))
  end

  it "devuelve la unión exacta de los endpoints por sucursal" do
    override_in(service, world.branch_a1, duration_minutes: 45)
    override_in(service, world.branch_a2, price_minor: 30_000)
    override_in(other_service, branch_a3, duration_minutes: 15)

    union = [ world.branch_a1, world.branch_a2, branch_a3 ].flat_map do |branch|
      get "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/appointments/branches/#{branch.id}/service_overrides",
          headers: manager.csrf_headers
      response.parsed_body["data"].pluck("id")
    end
    index

    expect(ids).to match_array(union)
  end

  it "un receptionist de una sucursal recibe solo la de su sucursal, aunque la empresa tenga más" do
    mine = override_in(service, world.branch_a1, duration_minutes: 45)
    override_in(service, world.branch_a2, price_minor: 30_000)

    index(session: sign_in(user_with_role("receptionist", world, branch: world.branch_a1)))

    expect(ids).to eq([ mine.id ])
  end

  it "un branch_manager recibe solo la de su sucursal" do
    override_in(service, world.branch_a1, duration_minutes: 45)
    mine = override_in(service, world.branch_a2, price_minor: 30_000)

    index(session: sign_in(user_with_role("branch_manager", world, branch: world.branch_a2)))

    expect(ids).to eq([ mine.id ])
  end

  it "un rol sin permiso de servicios recibe 403" do
    index(session: sign_in(user_with_role("org_admin", world)))

    expect(response).to have_http_status(:forbidden)
  end

  it "no cruza empresas: los overrides de otra empresa no aparecen" do
    override_in(service, world.branch_a1, duration_minutes: 45)
    foreign_service = create_in(world.organization, :service, company: world.company_b)
    override_in(foreign_service, world.branch_b1, duration_minutes: 10)

    index

    expect(response.parsed_body["data"].pluck("service_id")).to eq([ service.id ])
  end

  it "un cursor alterado responde 400" do
    index({ after: "no-es-un-cursor" })

    expect([ response.status, response.parsed_body["code"] ]).to eq([ 400, "pagination.invalid_cursor" ])
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
