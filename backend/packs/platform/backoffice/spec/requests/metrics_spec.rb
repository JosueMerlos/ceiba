require "rails_helper"

# Figures of the pilots: counts only, read one organization at a time.
RSpec.describe "Métricas de los pilotos en el back-office" do
  let(:staff) { create(:platform_staff, :enrolled) }
  let(:list_path) { "/api/v1/platform/metrics" }
  let(:zone) { "America/Managua" }

  before do
    # Wednesday 18 November 2026: the last complete week ends on Sunday 15.
    travel_to Time.utc(2026, 11, 18, 18)
    sign_in_staff(staff)
  end

  def data = response.parsed_body["data"]

  def detail_path(organization) = "/api/v1/platform/organizations/#{organization.id}/metrics"

  def operator_get(path, params = {}, host: StaffAuthenticationHelpers::HOST)
    host!(host)
    get path, params:
  end

  def local(day, hour = 9, minute = 0, month: 11) = ActiveSupport::TimeZone[zone].local(2026, month, day, hour, minute)

  def business(name, created_at: local(1, month: 10), baseline: nil)
    organization = create(:organization, name:, created_at:, baseline_no_show_percent: baseline)
    company = create_in(organization, :company)
    branch = create_in(organization, :branch, company:, time_zone: zone, phone_e164: "+50522223333")
    professional = create_in(organization, :professional, company:, display_name: "Profesional Secreta")
    customer = create_in(organization, :customer, company:, full_name: "Mariela Centinela", phone_e164: "+50588772210", email: "mariela@centinela.test")
    { organization:, company:, branch:, professional:, customer: }
  end

  def book(world, count, status:, day: 10)
    count.times do |index|
      at = local(day, 8 + (index / 10), index % 10 * 6)
      appointment = create_in(world[:organization], :appointment, professional: world[:professional], customer: world[:customer], branch: world[:branch],
                                                                  starts_at: at, ends_at: at + 5.minutes, status:, created_at: at - 1.day)
      create_in(world[:organization], :appointment_service, appointment:, price_minor: 987_654,
                                                            service: create_in(world[:organization], :service, company: world[:company]))
    end
  end

  def row(name) = data["organizations"].find { it["name"] == name }

  it "muestra el dato declarado, el del periodo y la diferencia, y dice cuándo falta", :aggregate_failures do
    declared = business("Con dato", baseline: 18)
    silent = business("Sin dato")
    [ declared, silent ].each do |world|
      book(world, 91, status: "completed")
      book(world, 9, status: "no_show", day: 11)
    end

    operator_get(list_path)

    expect(response).to have_http_status(:ok)
    expect(data["organizations"].pluck("name")).to eq([ "Con dato", "Sin dato" ])
    expect(row("Con dato")).to include("baseline_no_show_percent" => 18, "comparison" => { "result" => "lower", "points" => 9 })
    expect(row("Con dato")["totals"]).to include("finished" => 100, "no_shows" => 9, "no_show_percent" => 9, "created" => 100, "created_per_day" => 3.6)
    expect(row("Sin dato")).to include("baseline_no_show_percent" => nil, "comparison" => { "result" => "no_baseline", "points" => nil })
    expect(data["overall"]).to include("improved" => 1, "comparable" => 1, "created" => 200, "online_percent" => 0, "confirmed_percent" => nil)
    expect(data["period"]).to eq("key" => "4_weeks", "from" => "2026-10-19", "to" => "2026-11-15")
  end

  it "con pocas citas da el conteo sin comparar y sin porcentaje inventado" do
    world = business("Poco uso", baseline: 18)
    book(world, 12, status: "completed")
    book(world, 2, status: "no_show", day: 11)

    operator_get(list_path)

    expect(row("Poco uso")).to include("comparison" => { "result" => "few", "points" => nil })
  end

  it "deja fuera a las suspendidas y a las que aún no tienen una semana completa", :aggregate_failures do
    active = business("Activa")
    suspended = business("Suspendida")
    book(suspended, 25, status: "completed")
    business("Recién llegada", created_at: local(16))
    Tenancy::ChangeOrganizationStatus.suspend(organization_id: suspended[:organization].id, reason: "Fin del piloto")

    operator_get(list_path)

    expect(data["organizations"].pluck("id")).to eq([ active[:organization].id ])
    expect(data["overall"]).to include("created" => 0)

    operator_get(detail_path(suspended[:organization]))
    expect(response).to have_http_status(:not_found)
  end

  it "suma las empresas de una organización y conserva lo de un módulo desactivado" do
    world = business("Dos empresas")
    second = create_in(world[:organization], :company)
    other = { organization: world[:organization], company: second, branch: create_in(world[:organization], :branch, company: second),
              professional: create_in(world[:organization], :professional, company: second),
              customer: create_in(world[:organization], :customer, company: second) }
    book(world, 3, status: "completed")
    book(other, 4, status: "completed")

    operator_get(list_path)

    expect(row("Dos empresas")["totals"]).to include("finished" => 7)
  end

  describe "detalle" do
    let!(:world) { business("Salud y Estilo", created_at: local(3, month: 9), baseline: 18) }

    it "da 8 semanas por defecto, semana a semana", :aggregate_failures do
      book(world, 5, status: "completed")

      operator_get(detail_path(world[:organization]))

      expect(data["period"]).to eq("key" => "8_weeks", "from" => "2026-09-21", "to" => "2026-11-15")
      expect(data["organization"]).to include("name" => "Salud y Estilo", "weeks_count" => 8)
      expect(data["weeks"].size).to eq(8)
      expect(data["weeks"].last).to include("from" => "2026-11-09", "finished" => 5, "team_per_day" => nil)
    end

    it "desde el alta cuenta todas las semanas completas" do
      operator_get(detail_path(world[:organization]), { period: "since_signup" })

      expect(data["weeks"].first["from"]).to eq("2026-09-07")
    end

    it "sin semanas completas responde sin semanas", :aggregate_failures do
      fresh = business("Nueva", created_at: local(16))

      operator_get(detail_path(fresh[:organization]))

      expect(data["weeks"]).to eq([])
      expect(data["organization"]).to include("weeks_count" => 0)
      expect(data["period"]).to include("from" => nil, "to" => nil)
    end
  end

  describe "equipo activo por día" do
    def use(world, day, people, month: 11)
      people.each { |user| Access::TeamActivity.record(organization_id: world[:organization].id, user_id: user.id, now: local(day, 10, month:)) }
    end

    it "promedia los días con dato de cada negocio, sin mezclarlos y sin decir quién", :aggregate_failures do # rubocop:disable RSpec/ExampleLength -- two businesses, list and detail
      first = business("Primera")
      second = business("Segunda")
      users = create_list(:user, 4)
      # The day recording started (2 November) has no figure; the rest of that week counts, with 0 for a day without use.
      use(first, 2, users.first(1))
      use(first, 3, users.first(3))
      use(first, 4, users.first(2))
      use(second, 2, users.first(1))
      use(second, 9, users)
      Access::TeamActivity.close_days(now: local(16, 1, 20))

      operator_get(list_path)

      expect(row("Primera")["totals"]["team_per_day"]).to eq(0.4)
      expect(row("Segunda")["totals"]["team_per_day"]).to eq(0.3)
      expect(response.body).not_to include(users.first.id)

      operator_get(detail_path(first[:organization]))

      weeks = data["weeks"].to_h { [ it["from"], it["team_per_day"] ] }
      expect(weeks["2026-11-02"]).to eq(0.8)
      expect(weeks["2026-11-09"]).to eq(0.0)
      expect(weeks["2026-10-26"]).to be_nil
    end
  end

  it "no lleva datos personales ni ingresos", :aggregate_failures do # rubocop:disable RSpec/ExampleLength -- one walk over every key of both responses
    world = business("Sin PII", baseline: 10)
    book(world, 2, status: "completed")
    counts = %w[confirmed confirmed_percent created created_per_day finished no_show_percent no_shows online online_percent reminded team_per_day]
    row_keys = %w[baseline_no_show_percent comparison created_at id name totals weeks_count]

    operator_get(list_path)
    expect(data.keys).to contain_exactly("period", "overall", "organizations")
    expect(data["overall"].keys).to contain_exactly("improved", "comparable", "online", "created", "online_percent", "reminded", "confirmed", "confirmed_percent")
    expect(row("Sin PII").keys).to match_array(row_keys)
    expect(row("Sin PII")["totals"].keys).to match_array(counts)
    bodies = response.body.dup

    operator_get(detail_path(world[:organization]))
    expect(data.keys).to contain_exactly("period", "organization", "weeks")
    expect(data["organization"].keys).to match_array(row_keys)
    expect(data["weeks"].first.keys).to match_array(counts + %w[from])
    bodies << response.body

    [ "Mariela", "Centinela", "50588772210", "50522223333", "Profesional Secreta", staff.email, "987654" ].each do |sentinel|
      expect(bodies).not_to include(sentinel)
    end
  end

  [ "otro", "" ].each do |period|
    it "rechaza el periodo #{period.inspect} con 400" do
      operator_get(list_path, { period: })

      expect(response).to have_http_status(:bad_request)
    end
  end

  it "rechaza un periodo enviado como arreglo" do
    operator_get(list_path, { period: [ "4_weeks" ] })

    expect(response).to have_http_status(:bad_request)
  end

  describe "límite de reportes" do
    around do |example|
      Rack::Attack.enabled = true
      Rack::Attack.reset!
      example.run
    ensure
      Rack::Attack.reset!
      Rack::Attack.enabled = false
    end

    it "comparte los 30 por minuto entre la lista y el detalle" do
      world = business("Con límite")
      Rack::Attack.cache.store.increment("rate-limit:reports:#{staff.id}", RateLimiting.limit(:reports) - 1, expires_in: 1.minute)
      operator_get(list_path)
      expect(response).to have_http_status(:ok)

      operator_get(detail_path(world[:organization]))

      expect(response).to have_http_status(:too_many_requests)
    end
  end

  it "rechaza el periodo repetido" do
    operator_get("#{list_path}?period=4_weeks&period=8_weeks")

    expect(response).to have_http_status(:bad_request)
  end

  it "sin sesión o desde el host del panel responde el 404 uniforme", :aggregate_failures do
    operator_get(list_path, host: "www.example.com")
    expect(response).to have_http_status(:not_found)

    reset!
    operator_get(list_path)
    expect(response).to have_http_status(:not_found)
  end
end
