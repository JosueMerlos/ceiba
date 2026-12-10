require "swagger_helper"

# The booking page of a company, anonymous, by its slug: what the three steps need in ONE request (a slow 3G phone). Only what the
# page shows goes out: nothing about customers or appointments, no contact data of the professionals. A company with public booking
# turned off still answers (the page shows how to call), without services or professionals. An unknown slug, a suspended
# organization, an inactive company and the module off are the same 404.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
RSpec.describe "API pública v1: página de reserva" do
  let(:world) { build_access_world }
  let(:slug) { world.company_a.slug }
  let(:cut) { create_in(world.organization, :service, company: world.company_a, name: "Corte de dama", category: "Cabello", duration_minutes: 45, price_minor: 35_000, position: 1) }
  let(:dye) { create_in(world.organization, :service, company: world.company_a, name: "Tinte completo", category: "Color", duration_minutes: 90, price_minor: 120_000, position: 2) }
  let(:rosa) do
    create_in(world.organization, :professional, company: world.company_a, display_name: "Rosa Martínez", phone_e164: "+50588001122", email: "rosa@salon.com")
  end

  let!(:scenario) do
    with_tenant(world.organization) do
      [ world.company_a, world.company_b ].each { |company| Modules::Enable.call(company:, key: "appointments") }
      world.branch_a1.update!(name: "Sucursal Centro", address: "Plaza El Sol, módulo 6", phone_e164: "+50522701234")
      Appointments::WeeklySchedule.where(branch_id: world.branch_a1.id, owner_type: "branch").delete_all
    end
    create_in(world.organization, :weekly_schedule, branch: world.branch_a1, weekday: 1, starts_at_local: "08:00", ends_at_local: "12:00")
    create_in(world.organization, :weekly_schedule, branch: world.branch_a1, weekday: 1, starts_at_local: "13:00", ends_at_local: "18:00")
    create_in(world.organization, :professional_branch_assignment, professional: rosa, branch: world.branch_a1)
    [ cut, dye ].each { create_in(world.organization, :professional_service, professional: rosa, service: it) }
    create_in(world.organization, :branch_service_override, service: dye, branch: world.branch_a1, duration_minutes: nil, price_minor: 110_000)
  end

  def fetch(slug: self.slug, headers: {}) = get("/api/public/v1/c/#{slug}", headers:)
  def data = response.parsed_body["data"]

  def disable_booking(branch: nil)
    with_tenant(world.organization) { Modules::UpdateSettings.call(company: world.company_a, key: "appointments", branch:, settings: { "public_booking_enabled" => false }) }
  end

  describe "lo que la página necesita" do
    it "la empresa, sus sucursales con horario y overrides, los servicios y quién hace cada uno", :aggregate_failures do
      fetch

      expect(response).to have_http_status(:ok)
      expect(data["company"]).to eq("name" => world.company_a.name, "slug" => slug, "currency" => world.company_a.currency, "booking_enabled" => true)
      centro = data["branches"].find { it["id"] == world.branch_a1.id }
      expect(centro).to include("name" => "Sucursal Centro", "address" => "Plaza El Sol, módulo 6", "phone_e164" => "+50522701234", "time_zone" => world.branch_a1.time_zone)
      expect(centro["weekly_hours"]).to eq([ { "weekday" => 1, "opens_at" => "08:00", "closes_at" => "12:00" }, { "weekday" => 1, "opens_at" => "13:00", "closes_at" => "18:00" } ])
      expect(centro["service_overrides"]).to eq([ { "service_id" => dye.id, "duration_minutes" => nil, "price_minor" => 110_000 } ])
      expect(data["services"]).to eq([
        { "id" => cut.id, "name" => "Corte de dama", "category" => "Cabello", "duration_minutes" => 45, "price_minor" => 35_000 },
        { "id" => dye.id, "name" => "Tinte completo", "category" => "Color", "duration_minutes" => 90, "price_minor" => 120_000 }
      ])
      expect(data["professionals"]).to eq([
        { "id" => rosa.id, "display_name" => "Rosa Martínez", "service_ids" => [ cut.id, dye.id ], "branch_ids" => [ world.branch_a1.id ] }
      ])
      expect(data["branding"].keys).to include("primary_color", "assets")
    end

    it "deja fuera lo que no se puede reservar: profesional pausado o sin sucursal, servicio inactivo o que nadie hace, sucursal apagada o inactiva", :aggregate_failures do
      paused = create_in(world.organization, :professional, company: world.company_a, active: false)
      create_in(world.organization, :professional_branch_assignment, professional: paused, branch: world.branch_a1)
      create_in(world.organization, :professional_service, professional: paused, service: cut)
      loose = create_in(world.organization, :professional, company: world.company_a)
      create_in(world.organization, :professional_service, professional: loose, service: cut)
      inactive = create_in(world.organization, :service, company: world.company_a, active: false)
      create_in(world.organization, :professional_service, professional: rosa, service: inactive)
      create_in(world.organization, :service, company: world.company_a, name: "Sin profesional")
      disable_booking(branch: world.branch_a2)

      fetch

      expect(data["professionals"].pluck("id")).to eq([ rosa.id ])
      expect(data["services"].pluck("id")).to eq([ cut.id, dye.id ])
      expect(data["branches"].pluck("id")).to eq([ world.branch_a1.id ])
    end

    it "no muestra el contacto de los profesionales ni nada de otra empresa" do
      create_in(world.organization, :service, company: world.company_b, name: "Servicio Ajeno")

      fetch

      expect(response.body).not_to match(/88001122|rosa@salon|Servicio Ajeno|#{world.branch_b1.id}/)
    end

    it "revalida con ETag: sin cambios es un 304 y quitar un profesional de la sucursal cambia la respuesta", :aggregate_failures do
      fetch
      etag = response.headers["ETag"]
      expect(response.headers["Cache-Control"]).to include("public", "no-cache")

      fetch(headers: { "If-None-Match" => etag })
      expect(response).to have_http_status(:not_modified)

      with_tenant(world.organization) { Appointments::ProfessionalBranchAssignment.where(professional_id: rosa.id).delete_all }
      Rails.cache.clear
      fetch(headers: { "If-None-Match" => etag })
      expect(response).to have_http_status(:ok)
      expect(data["professionals"]).to eq([])
    end
  end

  describe "reservas apagadas" do
    it "responde con la empresa y cómo llamar, sin servicios ni profesionales", :aggregate_failures do
      disable_booking

      fetch

      expect(response).to have_http_status(:ok)
      expect(data["company"]["booking_enabled"]).to be(false)
      expect(data["branches"].pluck("phone_e164")).to include("+50522701234")
      expect(data["branches"]).to all(include("service_overrides" => []))
      expect([ data["services"], data["professionals"] ]).to eq([ [], [] ])
    end
  end

  describe "una puerta cerrada es siempre el mismo 404" do
    {
      "un slug desconocido" => -> { "no-existe-nunca" },
      "el módulo apagado" => -> { with_tenant(world.organization) { Modules::Disable.call(company: world.company_a, key: "appointments") } },
      "la organización suspendida" => -> { world.organization.update!(status: "suspended") },
      "la empresa inactiva" => -> { with_tenant(world.organization) { world.company_a.update!(status: "inactive") } }
    }.each do |door, close|
      it "con #{door}" do
        asked = instance_exec(&close)

        fetch(slug: asked.is_a?(String) ? asked : slug)

        expect([ response.status, response.parsed_body.except("request_id", "instance") ]).to eq(
          [ 404, { "type" => "urn:ceiba:error:resource.not_found", "title" => "No se encontró el recurso", "status" => 404, "code" => "resource.not_found" } ]
        )
      end
    end
  end

  path "/api/public/v1/c/{slug}" do
    parameter name: :slug, in: :path, schema: { type: :string, pattern: "^[a-z0-9-]{3,40}$" }, required: true, description: "Slug público de la empresa"

    get "Página de reserva de una empresa" do
      tags "Reserva pública"
      description "Anónimo. Todo lo que los tres pasos de la reserva necesitan en una sola petición: empresa, marca, sucursales con su horario " \
                  "semanal y sus overrides, servicios reservables y profesionales con los servicios que hacen. Con la reserva pública apagada " \
                  "responde la empresa y sus sucursales (para llamar), sin servicios ni profesionales. Revalida con ETag; la limita Rack::Attack (regla 5)."
      operationId "getPublicBookingPage"
      produces "application/json", "application/problem+json"
      security []

      response "200", "página de reserva" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/PublicBookingPage" } }

        run_test!
      end

      response "429", "más de 60 peticiones por minuto desde la misma IP para la misma empresa, contando la disponibilidad (rate_limit.exceeded)" do
        # Rate limiting is off in the test environment: it is turned on for this example only, with a limit of zero requests (the first one is already over it).
        around do |example|
          Rack::Attack.enabled = true
          Rack::Attack.reset!
          ENV["RATE_LIMIT_PUBLIC_AVAILABILITY"] = "0"
          example.run
        ensure
          ENV.delete("RATE_LIMIT_PUBLIC_AVAILABILITY")
          Rack::Attack.reset!
          Rack::Attack.enabled = false
        end

        header "Retry-After", schema: { type: :integer }, description: "Segundos hasta que se abre la ventana siguiente"
        header "RateLimit-Limit", schema: { type: :integer }, description: "Peticiones permitidas por ventana"
        header "RateLimit-Remaining", schema: { type: :integer }, description: "Peticiones restantes en la ventana (0)"
        header "RateLimit-Reset", schema: { type: :integer }, description: "Segundos hasta el reinicio de la ventana"

        schema "$ref" => "#/components/schemas/Problem"

        run_test! do |response|
          expect(response.parsed_body).to include("code" => "rate_limit.exceeded", "status" => 429)
          expect(response.headers).to include("Retry-After" => be_present, "RateLimit-Limit" => "0", "RateLimit-Remaining" => "0", "RateLimit-Reset" => be_present)
        end
      end

      response "404", "slug desconocido o puerta cerrada: siempre el mismo cuerpo" do
        let(:slug) { "no-existe-nunca" }

        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body).to include("code" => "resource.not_found") }
      end
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
