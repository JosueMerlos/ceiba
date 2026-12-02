require "rails_helper"

# GET .../branches/:branch_id/customers/:customer_id/appointments: one customer's appointments at the route's branch, newest
# first, for the customer profile. Keyset pagination over (starts_at, id).
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe "Historial de citas de un cliente: peticiones" do
  include ActiveSupport::Testing::TimeHelpers

  let(:world) { build_access_world }
  let(:receptionist) { user_with_role("receptionist", world, branch: world.branch_a1) }
  let(:signed_in) { sign_in(receptionist) }
  let(:service) { create_in(world.organization, :service, company: world.company_a, name: "Corte") }
  let(:professional) { create_in(world.organization, :professional, company: world.company_a, display_name: "Marta") }
  let(:customer) { create_in(world.organization, :customer, company: world.company_a) }

  before { with_tenant(world.organization) { Modules::Enable.call(company: world.company_a, key: "appointments") } }

  def path(customer_id: customer.id, branch: world.branch_a1)
    "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/appointments/branches/#{branch.id}/customers/#{customer_id}/appointments"
  end

  def history(query = {}, session: signed_in, **)
    get path(**), params: query, headers: session.csrf_headers
  end

  def appointment_at(starts_at, branch: world.branch_a1, status: "completed", who: customer, person: professional)
    with_tenant(world.organization) do
      columns = status == "cancelled" ? { cancelled_by: "staff", cancellation_reason: "other" } : {}
      create(:appointment, professional: person, branch:, customer: who, starts_at:, status:, **columns).tap { create(:appointment_service, appointment: it, service:) }
    end
  end

  def ids = response.parsed_body["data"].pluck("id")

  it "solo lista las citas de la sucursal de la ruta y de ese cliente" do
    own = appointment_at(Time.utc(2026, 11, 2, 15))
    appointment_at(Time.utc(2026, 11, 3, 15), branch: create_in(world.organization, :branch, company: world.company_a))
    appointment_at(Time.utc(2026, 11, 4, 15), who: create_in(world.organization, :customer, company: world.company_a))

    history

    expect(ids).to eq([ own.id ])
  end

  it "muestra el historial de un cliente archivado" do
    visit = appointment_at(Time.utc(2026, 11, 2, 15))
    with_tenant(world.organization) { Customers::Archive.call(customer:) }

    history

    expect(ids).to eq([ visit.id ])
  end

  it "un profesional, que solo ve sus propias citas, no lee el historial del cliente" do
    history(session: sign_in(user_with_role("professional", world, branch: world.branch_a1)))

    expect(response).to have_http_status(:forbidden)
  end

  it "responde 404 si el módulo de citas no está activo" do
    with_tenant(world.organization) { Modules::Disable.call(company: world.company_a, key: "appointments") }

    history

    expect(response).to have_http_status(:not_found)
  end

  it "hace el mismo número de consultas con 1 cita que con 6" do
    appointment_at(Time.utc(2026, 11, 2, 15))
    history
    count_one = count_queries { history }
    5.times { appointment_at(Time.utc(2026, 11, 3 + it, 15)) }

    expect(count_queries { history }).to eq(count_one)
  end

  it "con citas a la misma hora pagina sin perder ni repetir ninguna" do
    same = Array.new(3) { appointment_at(Time.utc(2026, 11, 2, 15), person: create_in(world.organization, :professional, company: world.company_a)) }
    older = appointment_at(Time.utc(2026, 11, 1, 15))

    pages = []
    history({ limit: 2 })
    pages << ids
    history({ limit: 2, after: response.parsed_body.dig("page", "next_cursor") })
    pages << ids

    expect(pages).to eq([ same.map(&:id).sort.reverse.first(2), [ same.map(&:id).min, older.id ] ])
  end

  it "un cursor alterado responde 400" do
    history({ after: "no-es-un-cursor" })

    expect([ response.status, response.parsed_body["code"] ]).to eq([ 400, "pagination.invalid_cursor" ])
  end

  context "con el filtro when" do
    let(:now) { Time.utc(2026, 11, 20, 12) }

    around { |example| travel_to(now) { example.run } }

    def book_mixed_history
      {
        up_far: appointment_at(now + 3.days, status: "confirmed"), up_near: appointment_at(now + 1.day, status: "scheduled"),
        checked_in_future: appointment_at(now + 2.days, status: "checked_in"),
        past_recent: appointment_at(now - 1.day), past_old: appointment_at(now - 4.days, status: "scheduled"),
        cancelled: appointment_at(now - 2.days, status: "cancelled"), no_show: appointment_at(now - 3.days, status: "no_show"),
        rescheduled: appointment_at(now - 5.days, status: "rescheduled")
      }
    end

    def problem_code = response.parsed_body["code"]

    it "when=upcoming lista las próximas de la más cercana a la más lejana" do
      rows = book_mixed_history

      history({ when: "upcoming" })

      expect(ids).to eq([ rows[:up_near].id, rows[:up_far].id ])
    end

    it "when=past lista las pasadas de la más reciente a la más antigua, sin la reprogramada" do
      rows = book_mixed_history

      history({ when: "past" })

      expect(ids).to eq(rows.values_at(:checked_in_future, :past_recent, :cancelled, :no_show, :past_old).map(&:id))
    end

    it "sin when sigue listando todo, también la reprogramada, de la más reciente a la más antigua" do
      rows = book_mixed_history

      history

      expect(ids).to eq(rows.values.sort_by(&:starts_at).reverse.map(&:id))
    end

    %w[otra UPCOMING].each do |invalid|
      it "when=#{invalid} responde 400 request.bad_request" do
        history({ when: invalid })

        expect([ response.status, problem_code ]).to eq([ 400, "request.bad_request" ])
      end
    end

    it "when vacío responde 400 request.bad_request" do
      history({ when: "" })

      expect([ response.status, problem_code ]).to eq([ 400, "request.bad_request" ])
    end

    it "when repetido responde 400 request.bad_request" do
      get "#{path}?when=upcoming&when=past", headers: signed_in.csrf_headers

      expect([ response.status, problem_code ]).to eq([ 400, "request.bad_request" ])
    end

    it "when como lista responde 400 request.bad_request" do
      get "#{path}?when[]=upcoming", headers: signed_in.csrf_headers

      expect([ response.status, problem_code ]).to eq([ 400, "request.bad_request" ])
    end

    it "con when no aparecen las citas del cliente en otra sucursal", :aggregate_failures do
      other = create_in(world.organization, :branch, company: world.company_a)
      appointment_at(now + 1.day, branch: other, status: "scheduled")
      appointment_at(now - 1.day, branch: other)
      own_upcoming = appointment_at(now + 2.days, status: "scheduled")
      own_past = appointment_at(now - 2.days)

      history({ when: "upcoming" })
      expect(ids).to eq([ own_upcoming.id ])
      history({ when: "past" })
      expect(ids).to eq([ own_past.id ])
    end

    it "recorre 105 pasadas con limit=100 sin repetir ni saltar ninguna" do
      expected = Array.new(105) { appointment_at(now - (it + 1).hours) }.map(&:id)
      appointment_at(now + 1.day, status: "scheduled")
      appointment_at(now - 200.hours, status: "rescheduled")

      history({ when: "past", limit: 100 })
      first_page = ids
      cursor = response.parsed_body.dig("page", "next_cursor")
      history({ when: "past", limit: 100, after: cursor })

      expect([ first_page.size, ids.size, first_page + ids ]).to eq([ 100, 5, expected ])
    end

    it "recorre las próximas en orden ascendente con cursor" do
      rows = Array.new(5) { appointment_at(now + (it + 1).days, status: "scheduled") }

      history({ when: "upcoming", limit: 2 })
      first_page = ids
      history({ when: "upcoming", limit: 2, after: response.parsed_body.dig("page", "next_cursor") })

      expect(first_page + ids).to eq(rows.first(4).map(&:id))
    end

    it "un profesional recibe 403 también con when" do
      history({ when: "upcoming" }, session: sign_in(user_with_role("professional", world, branch: world.branch_a1)))

      expect(response).to have_http_status(:forbidden)
    end

    it "un cliente de otra empresa responde 404 también con when" do
      foreign = create_in(world.organization, :customer, company: world.company_b)

      history({ when: "past" }, customer_id: foreign.id)

      expect(response).to have_http_status(:not_found)
    end

    it "hace el mismo número de consultas con when=past con 1 cita que con 6" do
      appointment_at(now - 1.day)
      history({ when: "past" })
      count_one = count_queries { history({ when: "past" }) }
      5.times { appointment_at(now - (it + 2).days) }

      expect(count_queries { history({ when: "past" }) }).to eq(count_one)
    end
  end

  def count_queries(&)
    queries = 0
    counter = ->(*, payload) { queries += 1 unless %w[SCHEMA TRANSACTION].include?(payload[:name]) || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE|SET|RESET)/i) }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &)
    queries
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
