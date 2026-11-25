require "rails_helper"

# GET .../branches/:branch_id/customers/:customer_id/appointment_stats: the customer's figures at the route's branch. Same
# policy and same branch filter as the history, resolved in ONE query over appointments.
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe "Cifras de citas de un cliente: peticiones" do
  let(:world) { build_access_world }
  let(:receptionist) { user_with_role("receptionist", world, branch: world.branch_a1) }
  let(:signed_in) { sign_in(receptionist) }
  let(:service) { create_in(world.organization, :service, company: world.company_a, name: "Corte") }
  let(:professional) { create_in(world.organization, :professional, company: world.company_a, display_name: "Marta") }
  let(:customer) { create_in(world.organization, :customer, company: world.company_a) }

  before { with_tenant(world.organization) { Modules::Enable.call(company: world.company_a, key: "appointments") } }

  def stats_path(customer_id: customer.id, branch: world.branch_a1)
    "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/appointments/branches/#{branch.id}/customers/#{customer_id}/appointment_stats"
  end

  def stats(query = {}, session: signed_in, **)
    get stats_path(**), params: query, headers: session.csrf_headers
  end

  def appointment_at(starts_at, branch: world.branch_a1, status: "completed", who: customer, person: professional)
    with_tenant(world.organization) do
      columns = status == "cancelled" ? { cancelled_by: "staff", cancellation_reason: "other" } : {}
      create(:appointment, professional: person, branch:, customer: who, starts_at:, status:, **columns)
    end
  end

  def figures = response.parsed_body["data"]

  # Only the aggregate over appointments: the request also validates the customer and the module, like the history does.
  def appointment_queries(&)
    queries = 0
    counter = lambda do |*, payload|
      queries += 1 if payload[:sql].match?(/FROM "appointments"/) && !payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/i)
    end
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &)
    queries
  end

  it "solo cuenta las citas de la sucursal de la ruta y de ese cliente" do
    appointment_at(Time.utc(2026, 11, 2, 15))
    appointment_at(Time.utc(2026, 11, 3, 15), branch: create_in(world.organization, :branch, company: world.company_a))
    appointment_at(Time.utc(2026, 11, 4, 15), who: create_in(world.organization, :customer, company: world.company_a))

    stats

    expect(figures).to include("total" => 1, "attended" => 1, "no_show" => 0)
  end

  it "da las mismas cifras que el historial de la sucursal" do
    appointment_at(Time.utc(2026, 11, 2, 15))
    appointment_at(Time.utc(2026, 11, 5, 15), status: "no_show")
    appointment_at(Time.utc(2026, 11, 7, 15), status: "cancelled")
    appointment_at(Time.utc(2026, 12, 1, 15), status: "scheduled")

    stats
    expected_total = figures["total"]
    get "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/appointments/branches/#{world.branch_a1.id}/customers/#{customer.id}/appointments",
        headers: signed_in.csrf_headers

    expect(response.parsed_body["data"].size).to eq(expected_total)
  end

  it "resuelve el agregado en UNA sola consulta, con 1 cita o con 6" do
    appointment_at(Time.utc(2026, 11, 2, 15))
    stats
    count_one = appointment_queries { stats }
    5.times { appointment_at(Time.utc(2026, 11, 3 + it, 15)) }

    expect(count_one).to eq(1)
    expect(appointment_queries { stats }).to eq(1)
    expect(figures["total"]).to eq(6)
  end

  it "un profesional, que solo ve sus propias citas, recibe 403 como en el historial" do
    stats(session: sign_in(user_with_role("professional", world, branch: world.branch_a1)))

    expect(response).to have_http_status(:forbidden)
  end

  it "responde 404 si el módulo de citas no está activo" do
    with_tenant(world.organization) { Modules::Disable.call(company: world.company_a, key: "appointments") }

    stats

    expect(response).to have_http_status(:not_found)
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
