require "rails_helper"

# GET .../branches/:branch_id/customers/:customer_id/appointment_stats: the customer's figures at the route's branch. Same
# policy and same branch filter as the history, resolved in ONE query over appointments.
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe "Cifras de citas de un cliente: peticiones" do
  include ActiveSupport::Testing::TimeHelpers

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

  it "da las mismas cifras que el historial de la sucursal, que además lista la reprogramada" do
    %w[completed checked_in no_show rescheduled cancelled scheduled].each_with_index do |status, day|
      appointment_at(Time.utc(2026, 11, 2 + day, 15), status:)
    end

    stats
    counted = figures
    get "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/appointments/branches/#{world.branch_a1.id}/customers/#{customer.id}/appointments",
        headers: signed_in.csrf_headers
    statuses = response.parsed_body["data"].pluck("status")

    expect(statuses.size).to eq(counted["total"] + 1)
    expect(counted).to include(
      "attended" => statuses.count { %w[completed checked_in].include?(it) },
      "no_show" => statuses.count("no_show")
    )
    expect(counted.values_at("total", "attended", "no_show")).to eq([ 5, 2, 1 ])
  end

  it "un company_manager de la empresa lee las cifras" do
    appointment_at(Time.utc(2026, 11, 2, 15))

    stats(session: sign_in(user_with_role("company_manager", world, company: world.company_a)))

    expect([ response.status, figures["total"] ]).to eq([ 200, 1 ])
  end

  it "un receptionist de A1 que pide las cifras en A2 recibe 404, como cualquier ruta de una sucursal que no ve" do
    appointment_at(Time.utc(2026, 11, 2, 15), branch: world.branch_a2)

    stats(branch: world.branch_a2)

    expect(response).to have_http_status(:not_found)
  end

  it "un cliente de otra organización responde 404" do
    other_organization = create(:organization)
    foreign = create_in(other_organization, :customer, company: create_in(other_organization, :company))

    stats(customer_id: foreign.id)

    expect(response).to have_http_status(:not_found)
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

  context "con próximas y pasadas" do
    let(:now) { Time.utc(2026, 11, 20, 12) }

    around { |example| travel_to(now) { example.run } }

    # 3 upcoming (scheduled, confirmed, +1), 5 past (checked_in future, completed, no_show, cancelled, scheduled in the past), 1 rescheduled.
    def book_mixed_history
      [ [ "scheduled", 1 ], [ "confirmed", 2 ], [ "confirmed", 3 ], [ "checked_in", 4 ], [ "completed", -1 ],
        [ "no_show", -2 ], [ "cancelled", -3 ], [ "scheduled", -4 ], [ "rescheduled", -5 ] ].each do |status, days|
        appointment_at(now + days.days, status:)
      end
    end

    it "cuenta upcoming = 3, past = 5 y total = 8 sin contar la reprogramada" do
      book_mixed_history

      stats

      expect(figures).to include("total" => 8, "upcoming" => 3, "past" => 5)
    end

    it "una cita confirmada exactamente en este instante es pasada" do
      appointment_at(now, status: "confirmed")

      stats

      expect(figures).to include("upcoming" => 0, "past" => 1)
    end

    it "upcoming y past suman siempre el total" do
      book_mixed_history

      stats

      expect(figures["upcoming"] + figures["past"]).to eq(figures["total"])
    end

    it "no cuenta las citas de la misma persona en otra sucursal" do
      appointment_at(now + 1.day, branch: world.branch_a2, status: "scheduled")
      appointment_at(now - 1.day, branch: world.branch_a2)

      stats

      expect(figures).to include("total" => 0, "upcoming" => 0, "past" => 0)
    end

    it "un cliente sin citas responde ceros" do
      stats

      expect(figures).to include("upcoming" => 0, "past" => 0)
    end

    it "sigue resolviendo todo en UNA sola consulta con las cifras nuevas" do
      book_mixed_history

      expect(appointment_queries { stats }).to eq(1)
    end

    it "las listas del historial suman las cifras: upcoming ∪ past = total" do
      book_mixed_history
      base = "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/appointments/branches/#{world.branch_a1.id}/customers/#{customer.id}/appointments"
      stats
      counted = figures
      ids_for = lambda do |kind|
        get base, params: { when: kind }, headers: signed_in.csrf_headers
        response.parsed_body["data"].pluck("id")
      end
      upcoming = ids_for.call("upcoming")
      past = ids_for.call("past")

      expect([ upcoming.size, past.size, (upcoming & past).size ]).to eq([ counted["upcoming"], counted["past"], 0 ])
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
