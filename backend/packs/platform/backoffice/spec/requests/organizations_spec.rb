require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers -- every example needs the operator, the organization and the support session.

# The operator's organizations: list, detail, guided signup, modules and suspension.
RSpec.describe "Organizaciones del back-office" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled, full_name: "Ada Operadora") }
  let!(:csrf) { sign_in_staff(staff) }
  let(:base) { "/api/v1/platform" }
  let(:signup) do
    {
      organization: { name: "Clínica Sonrisas", legal_name: "Sonrisas S.A." },
      company: { name: "Sonrisas", slug: "sonrisas", business_type: "dental", currency: "NIO" },
      branch: { name: "Central", address: "Del parque 1c.", phone_e164: "+50588887777", time_zone: "America/Managua" }
    }
  end

  def data = response.parsed_body["data"]

  def count_queries(&)
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name].in?([ "SCHEMA", "TRANSACTION" ]) || payload[:cached] }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &)
    count
  end

  def principal_of(user) = Identity::Principal::User.new(id: user.id, email: user.email, full_name: user.full_name)

  def operator_get(path, params = {})
    host!(StaffAuthenticationHelpers::HOST)
    get "#{base}/#{path}", params:
  end

  def operator_write(verb, path, body = {}, token: csrf)
    host!(StaffAuthenticationHelpers::HOST)
    public_send(verb, "#{base}/#{path}", params: body, headers: staff_headers(token), as: :json)
  end

  def audited(organization_id, action)
    organization = Tenancy::Directory.organization!(organization_id)
    with_tenant(organization) do
      ApplicationRecord.connection.select_all("SELECT actor_type, actor_id, metadata FROM audit_events WHERE action = '#{action}'").to_a
    end
  end

  def row_counts
    %w[organizations companies branches].map { |table| OwnerConnection.with { |owner| owner.select_value("SELECT count(*) FROM #{table}") } }
  end

  def signed_up(slug: "sonrisas", name: "Clínica Sonrisas")
    operator_write(:post, "organizations", signup.deep_merge(organization: { name: }, company: { slug: }))
    data.fetch("id")
  end

  describe "alta" do
    it "crea la organización, la empresa, la sucursal y el módulo de citas, con el operador como actor", :aggregate_failures do
      operator_write(:post, "organizations", signup)

      expect(response).to have_http_status(:created)
      company = data["companies"].sole
      expect(company).to include("name" => "Sonrisas", "slug" => "sonrisas", "currency" => "NIO")
      expect(company["branches"].sole["name"]).to eq("Central")
      expect(company["modules"].find { it["key"] == "appointments" }["enabled"]).to be(true)
      expect(data).to include("status" => "active", "owner" => nil, "provisioned_by" => "Ada Operadora")
      expect(audited(data["id"], "organization.provisioned").sole.values_at("actor_type", "actor_id")).to eq([ "platform_staff", staff.id ])
    end

    it "un enlace ocupado responde 409 sin dejar nada creado", :aggregate_failures do
      signed_up

      before = row_counts
      operator_write(:post, "organizations", signup.deep_merge(organization: { name: "Otra" }))

      expect(response).to have_http_status(:conflict)
      expect(response.parsed_body["code"]).to eq("tenancy.slug_taken")
      expect(row_counts).to eq(before)
    end

    it "una zona horaria inválida responde 422 señalando el campo" do
      operator_write(:post, "organizations", signup.deep_merge(branch: { time_zone: "Marte/Olimpo" }))

      expect(response).to have_http_status(:unprocessable_content)
      expect(response.parsed_body["errors"].map { it["field"] }).to include("time_zone")
    end

    it "una clave ajena responde 400" do
      operator_write(:post, "organizations", signup.deep_merge(organization: { status: "suspended" }))

      expect(response).to have_http_status(:bad_request)
    end

    it "sin token CSRF no existe" do
      operator_write(:post, "organizations", signup, token: nil)

      expect(response).to have_http_status(:not_found)
      expect(row_counts.first).to eq(0)
    end
  end

  describe "listado" do
    let!(:ids) { [ signed_up, signed_up(slug: "barberia-leon", name: "Barbería León") ] }

    it "trae cada organización con sus conteos, enlaces, dueño, estado y fecha", :aggregate_failures do
      operator_get("organizations")

      expect(data.map { it["id"] }).to eq(ids.reverse)
      expect(data.last).to include("name" => "Clínica Sonrisas", "status" => "active", "companies_count" => 1, "branches_count" => 1,
                                   "slugs" => [ "sonrisas" ], "owner" => nil)
      expect(data.last["created_at"]).to be_present
    end

    it "muestra al dueño y lo encuentra por su correo" do
      owner = create(:user, email: "duena@sonrisas.test", full_name: "Dueña Sonrisas")
      organization = Tenancy::Directory.organization!(ids.first)
      with_tenant(organization) { Access::GrantRole.call(user: principal_of(owner), role_key: "org_owner", organization:) }

      operator_get("organizations", q: "DUENA@sonri")

      expect(data.map { it.dig("owner", "email") }).to eq([ "duena@sonrisas.test" ])
    end

    it "busca por nombre y por enlace, y toma el % como texto" do
      found = [ "León", "barberia-le", "%" ].map do |q|
        operator_get("organizations", q:)
        data.map { it["name"] }
      end

      expect(found).to eq([ [ "Barbería León" ], [ "Barbería León" ], [] ])
    end

    it "filtra por estado y rechaza uno desconocido", :aggregate_failures do
      operator_write(:post, "organizations/#{ids.first}/suspension", { reason: "Fin del piloto" })

      found = %w[active suspended].map do |status|
        operator_get("organizations", status:)
        data.map { it["id"] }
      end
      operator_get("organizations", status: "otra")

      expect(found).to eq([ [ ids.last ], [ ids.first ] ])
      expect(response).to have_http_status(:bad_request)
    end

    it "pagina de a 25 sin repetir ni saltar, con consultas constantes", :aggregate_failures do
      one = count_queries { operator_get("organizations") }
      24.times { |number| signed_up(slug: "negocio-#{number}", name: "Negocio #{number}") }

      many = count_queries { operator_get("organizations") }
      first = data.map { it["id"] }
      cursor = response.parsed_body.dig("page", "next_cursor")
      operator_get("organizations", after: cursor)

      expect(first.size).to eq(25)
      expect((first + data.map { it["id"] }).uniq.size).to eq(26)
      expect(many).to eq(one)
    end
  end

  describe "detalle y enlace" do
    it "una organización inexistente con sesión responde 404" do
      operator_get("organizations/#{SecureRandom.uuid_v7}")

      expect(response).to have_http_status(:not_found)
    end

    it "dice si un enlace está libre, ocupado, reservado o mal formado", :aggregate_failures do
      signed_up

      answers = %w[otro-negocio sonrisas admin A_B].map do |slug|
        operator_get("slug_availability", slug:)
        data.values_at("available", "reason", "suggestions")
      end

      expect(answers[0]).to eq([ true, nil, [] ])
      expect(answers[1]).to eq([ false, "taken", %w[sonrisas-2 sonrisas-3] ])
      expect(answers[2].first(2)).to eq([ false, "reserved" ])
      expect(answers[3].first(2)).to eq([ false, "invalid" ])
    end
  end

  describe "módulos" do
    let!(:id) { signed_up }
    let(:company_id) do
      operator_get("organizations/#{id}")
      data["companies"].sole["id"]
    end

    it "activa y desactiva un módulo auditado con el operador, y repetir no cambia nada", :aggregate_failures do
      path = "organizations/#{id}/companies/#{company_id}/modules/appointments"

      changes = [ false, false, true ].map do |enabled|
        operator_write(:put, path, { enabled: })
        data["changed"]
      end

      expect(changes).to eq([ true, false, true ])
      expect(audited(id, "module.disabled").sole["actor_type"]).to eq("platform_staff")
      expect(audited(id, "module.enabled").last["actor_id"]).to eq(staff.id)
    end

    it "una empresa de otra organización en la ruta es un 404" do
      other = signed_up(slug: "otro-negocio", name: "Otro")

      operator_write(:put, "organizations/#{other}/companies/#{company_id}/modules/appointments", { enabled: false })

      expect(response).to have_http_status(:not_found)
    end

    it "un módulo desconocido es un 404" do
      operator_write(:put, "organizations/#{id}/companies/#{company_id}/modules/nada", { enabled: true })

      expect(response.parsed_body["code"]).to eq("modules.unknown_module")
    end
  end

  describe "suspensión" do
    let!(:id) { signed_up }

    it "exige un motivo" do
      operator_write(:post, "organizations/#{id}/suspension", { reason: " " })

      expect(response).to have_http_status(:unprocessable_content)
      expect(response.parsed_body["code"]).to eq("tenancy.suspension_invalid")
    end

    it "suspende y reactiva: el panel y la reserva se cierran y vuelven", :aggregate_failures do # rubocop:disable RSpec/ExampleLength
      member = create(:user, password: AuthenticationHelpers::DEFAULT_PASSWORD)
      organization = Tenancy::Directory.organization!(id)
      with_tenant(organization) { Access::GrantRole.call(user: principal_of(member), role_key: "org_owner", organization:) }
      panel = lambda do
        reset!
        host!("www.example.com")
        get "/api/public/v1/c/sonrisas"
        booking = response.status
        sign_in(member)
        get "/api/v1/organizations/#{id}/companies"
        [ booking, response.status ]
      end

      operator_write(:post, "organizations/#{id}/suspension", { reason: "Fin del piloto" })
      suspended = panel.call
      reset!
      operator_write(:delete, "organizations/#{id}/suspension", {}, token: sign_in_staff(create(:platform_staff, :enrolled)))
      reactivated = panel.call

      expect(suspended).to eq([ 404, 403 ])
      expect(reactivated).to eq([ 200, 200 ])
      expect(audited(id, "organization.suspended").sole["actor_id"]).to eq(staff.id)
    end
  end

  it "sin sesión cada ruta responde como una que no existe", :aggregate_failures do
    reset!
    host!(StaffAuthenticationHelpers::HOST)
    get "#{base}/no-existe"
    expected = [ response.status, response.parsed_body.except("request_id", "instance") ]

    [ "organizations", "organizations/#{SecureRandom.uuid_v7}", "slug_availability?slug=abc" ].each do |path|
      get "#{base}/#{path}"

      expect([ response.status, response.parsed_body.except("request_id", "instance") ]).to eq(expected), path
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
