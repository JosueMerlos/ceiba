require "swagger_helper"

# PUBLIC booking: anonymous, by the company's slug, always with an Idempotency-Key. The answer describes the booked appointment
# and never anything about the customer (neither the registered record nor what the visitor typed): an anonymous caller must
# not learn whether a phone already belongs to a customer. Every door that is closed, or that would describe the catalog, is
# the same 404 as an unknown slug.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
RSpec.describe "API pública v1: reservar una cita" do
  include ActiveSupport::Testing::TimeHelpers

  let(:world) { build_access_world }
  let(:slug) { world.company_a.slug }
  let(:service) { create_in(world.organization, :service, company: world.company_a, name: "Corte de dama", duration_minutes: 45, price_minor: 35_000) }
  let(:professional) { create_in(world.organization, :professional, company: world.company_a, display_name: "Rosa Martínez") }
  # Monday 16 Nov 2026, 10:00 in America/Managua.
  let(:starts_at) { "2026-11-16T16:00:00Z" }
  let(:visitor) { { full_name: "Mariela Castro", phone: "88772210", email: "mariela@correo.com" } }
  let(:attributes) do
    { branch_id: world.branch_a1.id, service_ids: [ service.id ], professional_id: professional.id, starts_at:, customer: visitor,
      notes: "Tengo el cabello largo", reminders: { whatsapp: false, email: false } }
  end
  let(:key) { SecureRandom.uuid }

  let!(:scenario) do
    with_tenant(world.organization) { [ world.company_a, world.company_b ].each { |company| Modules::Enable.call(company:, key: "appointments") } }
    create_in(world.organization, :professional_branch_assignment, professional:, branch: world.branch_a1)
    create_in(world.organization, :professional_service, professional:, service:)
    with_tenant(world.organization) { Appointments::WeeklySchedule.where(branch_id: world.branch_a1.id, owner_type: "branch").delete_all }
    create_in(world.organization, :weekly_schedule, branch: world.branch_a1, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
    create_in(world.organization, :weekly_schedule, branch: world.branch_a1, professional:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
  end

  before { travel_to Time.utc(2026, 11, 11, 12) }

  after { travel_back }

  def reserve(slug: self.slug, key: self.key, user_agent: "Mozilla/5.0 (Android)", **overrides)
    headers = { "CONTENT_TYPE" => "application/json", "HTTP_USER_AGENT" => user_agent }
    headers["Idempotency-Key"] = key if key
    post "/api/public/v1/c/#{slug}/appointments", params: attributes.merge(overrides).to_json, headers:
  end

  def appointments = with_tenant(world.organization) { Appointments::Appointment.where(company_id: world.company_a.id).to_a }
  def customers = with_tenant(world.organization) { Customers::Customer.where(company_id: world.company_a.id).to_a }
  def body_without_noise = [ response.status, response.parsed_body.except("request_id", "instance") ]

  describe "una reserva" do
    it "queda en la agenda con origen public_booking, el profesional del hueco y un actor del sistema", :aggregate_failures do
      reserve

      expect(response).to have_http_status(:created)
      expect(appointments.map { it.attributes.slice("source", "professional_id", "branch_id", "created_by_type", "notes") }).to eq(
        [ { "source" => "public_booking", "professional_id" => professional.id, "branch_id" => world.branch_a1.id, "created_by_type" => "system",
            "notes" => "Tengo el cabello largo" } ]
      )
      expect(customers.map(&:full_name)).to eq([ "Mariela Castro" ])
    end

    it "no devuelve ningún dato del cliente, ni el escrito ni el registrado", :aggregate_failures do
      create_in(world.organization, :customer, company: world.company_a, full_name: "Nombre Registrado", phone_e164: "+50588772210", email: "otra@correo.com")

      reserve

      expect(response).to have_http_status(:created)
      expect(response.body).not_to match(/Registrado|Mariela|Castro|8877|2210|correo\.com/)
      expect(response.parsed_body["data"].keys).to contain_exactly("id", "starts_at", "ends_at", "branch", "professional", "services", "total")
    end

    it "devuelve un enlace para ver, cambiar o cancelar la cita, de origen reserva, que no se guarda en claro", :aggregate_failures do
      reserve

      token = response.parsed_body["manage_token"]
      expect(token).to match(/\A[A-Za-z0-9_-]{43}\z/)
      link = with_tenant(world.organization) { Appointments::ManageLink.resolve(company: world.company_a, token:) }
      expect([ link.appointment_id, link.origin, link.token_digest ]).to eq([ appointments.sole.id, "booking", OpenSSL::Digest::SHA256.hexdigest(token) ])
    end

    it "repetir la reserva con la misma clave devuelve el mismo enlace, sin emitir otro" do
      reserve
      first = response.parsed_body["manage_token"]

      reserve

      expect([ response.parsed_body["manage_token"], with_tenant(world.organization) { Appointments::PublicToken.count } ]).to eq([ first, 1 ])
    end

    it "responde igual con un teléfono que ya es cliente que con uno nuevo" do
      reserve
      new_phone = response.parsed_body["data"].except("id")
      create_in(world.organization, :customer, company: world.company_a, full_name: "Otra Persona", phone_e164: "+50557001122")

      reserve(key: SecureRandom.uuid, starts_at: "2026-11-16T17:00:00Z", customer: visitor.merge(phone: "57001122"))

      expect(response.parsed_body["data"].except("id")).to eq(new_phone.merge("starts_at" => "2026-11-16T17:00:00Z", "ends_at" => "2026-11-16T17:45:00Z"))
    end

    it "con datos inválidos responde igual con un teléfono nuevo que con uno que ya es cliente" do
      reserve(customer: visitor.merge(full_name: "M" * 121, email: "mal@"))
      new_phone = body_without_noise
      create_in(world.organization, :customer, company: world.company_a, phone_e164: "+50588772210")

      reserve(key: SecureRandom.uuid, customer: visitor.merge(full_name: "M" * 121, email: "mal@"))

      expect(body_without_noise).to eq(new_phone)
      expect(new_phone.first).to eq(422)
    end

    it "con un nombre de solo espacios Unicode y una hora pasada responde igual con un teléfono nuevo que con uno que ya es cliente" do
      invalid = { starts_at: "2026-11-10T16:00:00Z", customer: visitor.merge(full_name: "  ") }
      reserve(**invalid)
      new_phone = body_without_noise
      create_in(world.organization, :customer, company: world.company_a, phone_e164: "+50588772210")

      reserve(key: SecureRandom.uuid, **invalid)

      expect(body_without_noise).to eq(new_phone)
      expect(new_phone.first).to eq(422)
    end

    it "con una hora pasada responde 422 sin buscar ni crear al cliente", :aggregate_failures do
      allow(Customers::FindOrCreate).to receive(:call).and_call_original

      reserve(starts_at: "2026-11-10T16:00:00Z")

      expect([ response.status, response.parsed_body["errors"]&.map { it.slice("field", "code") } ]).to eq(
        [ 422, [ { "field" => "starts_at", "code" => "in_the_past" } ] ]
      )
      expect(Customers::FindOrCreate).not_to have_received(:call)
      expect(customers).to be_empty
    end
  end

  describe "doble envío" do
    it "la misma clave con el mismo cuerpo crea una sola cita y repite la respuesta", :aggregate_failures do
      reserve
      first = response.parsed_body
      reserve

      expect(response.parsed_body).to eq(first)
      expect(appointments.size).to eq(1)
    end

    it "sin Idempotency-Key es un 400 idempotency.key_required y no reserva" do
      reserve(key: nil)

      expect([ response.status, response.parsed_body["code"], appointments.size ]).to eq([ 400, "idempotency.key_required", 0 ])
    end

    it "la misma clave con otro cuerpo es un 409 idempotency.key_reused" do
      reserve
      reserve(notes: "otra nota")

      expect([ response.status, response.parsed_body["code"] ]).to eq([ 409, "idempotency.key_reused" ])
    end
  end

  describe "una puerta cerrada o un dato del catálogo es siempre el mismo 404" do
    def unknown_slug_body
      reserve(slug: "no-existe-nunca", key: SecureRandom.uuid)
      body_without_noise
    end

    {
      "la reserva pública apagada en la empresa" => lambda {
        with_tenant(world.organization) { Modules::UpdateSettings.call(company: world.company_a, key: "appointments", settings: { "public_booking_enabled" => false }) }
      },
      "la reserva pública apagada en la sucursal" => lambda {
        with_tenant(world.organization) do
          Modules::UpdateSettings.call(company: world.company_a, key: "appointments", branch: world.branch_a1, settings: { "public_booking_enabled" => false })
        end
      },
      "el módulo apagado" => -> { with_tenant(world.organization) { Modules::Disable.call(company: world.company_a, key: "appointments") } },
      "el profesional pausado" => -> { with_tenant(world.organization) { professional.update!(active: false) } },
      "el servicio inactivo" => -> { with_tenant(world.organization) { service.update!(active: false) } },
      "una sucursal de otra empresa" => -> { attributes[:branch_id] = world.branch_b1.id },
      "un profesional sin asignación a la sucursal" => lambda {
        other = create_in(world.organization, :professional, company: world.company_a)
        create_in(world.organization, :professional_service, professional: other, service:)
        attributes[:professional_id] = other.id
      }
    }.each do |door, close|
      it "con #{door}" do
        expected = unknown_slug_body
        instance_exec(&close)

        reserve

        expect(body_without_noise).to eq(expected)
        expect(appointments).to be_empty
      end
    end

    it "con un cliente que el modelo rechaza tras pasar la validación del visitante" do
      expected = unknown_slug_body
      rejected = with_tenant(world.organization) { Customers::Customer.new(company_id: world.company_a.id).tap(&:validate) }
      allow(Customers::FindOrCreate).to receive(:call).and_raise(ActiveRecord::RecordInvalid.new(rejected))

      reserve

      expect(body_without_noise).to eq(expected)
      expect(appointments).to be_empty
    end
  end

  describe "consentimiento de recordatorios" do
    def consents
      with_tenant(world.organization) { Notifications::CustomerConsent.where(company_id: world.company_a.id).to_a }
    end

    it "registra cada canal marcado con origen public_booking, la IP y el navegador de la petición", :aggregate_failures do
      reserve(reminders: { whatsapp: true, email: true })

      expect(response).to have_http_status(:created)
      expect(consents.map { [ it.purpose, it.channel, it.source, it.evidence.keys.sort ] }).to contain_exactly(
        [ "appointment_reminders", "whatsapp", "public_booking", %w[ip user_agent] ],
        [ "appointment_reminders", "email", "public_booking", %w[ip user_agent] ]
      )
    end

    it "guarda el navegador recortado: un anónimo no infla la evidencia" do
      reserve(user_agent: "M" * 5_000, reminders: { whatsapp: true })

      expect(consents.map { it.evidence["user_agent"].length }).to eq([ 512 ])
    end

    it "un navegador con bytes inválidos después del 255 responde igual a un teléfono nuevo que a uno con consentimiento" do
      hostile = "#{'M' * 300}\u0000\xFF fin".b
      reserve(user_agent: hostile, reminders: { whatsapp: true })
      new_phone = response.status
      customer = create_in(world.organization, :customer, company: world.company_a, phone_e164: "+50557001122")
      with_tenant(world.organization) do
        Notifications::Consent.grant(company: world.company_a, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp",
                                     source: "staff_entry")
      end

      reserve(key: SecureRandom.uuid, user_agent: hostile, customer: visitor.merge(phone: "57001122"), reminders: { whatsapp: true },
              starts_at: "2026-11-16T17:00:00Z")

      expect([ new_phone, response.status ]).to eq([ 201, 201 ])
    end

    it "sin casillas no registra ninguno" do
      reserve

      expect([ response.status, consents ]).to eq([ 201, [] ])
    end

    it "la casilla de correo sin correo es un 422 en reminders.email" do
      reserve(customer: visitor.except(:email), reminders: { whatsapp: false, email: true })

      expect(response.parsed_body["errors"]).to contain_exactly(a_hash_including("field" => "reminders.email", "code" => "email_required"))
    end

    it "responde igual a un cliente con otro correo que a uno nuevo, aunque solo al nuevo le registre el correo" do
      reserve(reminders: { whatsapp: true, email: true })
      new_customer = [ response.status, response.parsed_body["data"].except("id") ]
      with_tenant(world.organization) { Appointments::Appointment.delete_all && Notifications::CustomerConsent.delete_all && Customers::Customer.delete_all }
      create_in(world.organization, :customer, company: world.company_a, phone_e164: "+50588772210", email: "otra@correo.com")

      reserve(key: SecureRandom.uuid, reminders: { whatsapp: true, email: true })

      expect([ response.status, response.parsed_body["data"].except("id") ]).to eq(new_customer)
      expect(consents.map(&:channel)).to eq(%w[whatsapp])
    end
  end

  describe "lo que sí se dice" do
    it "`professional_id = any` es un 422 any_not_allowed: la página envía el profesional concreto del hueco" do
      reserve(professional_id: "any")

      expect(response.parsed_body["errors"]).to contain_exactly(a_hash_including("field" => "professional_id", "code" => "any_not_allowed"))
    end

    it "una hora pasada es un 422 in_the_past" do
      reserve(starts_at: "2026-11-10T16:00:00Z")

      expect(response.parsed_body["errors"]).to contain_exactly(a_hash_including("field" => "starts_at", "code" => "in_the_past"))
    end

    it "una hora que ya se ocupó es un 409 y no deja un cliente nuevo" do
      reserve
      reserve(key: SecureRandom.uuid, customer: visitor.merge(phone: "57001122"))

      expect([ response.status, response.parsed_body["code"] ]).to eq([ 409, "appointments.slot_unavailable" ])
      expect(customers.size).to eq(1)
    end

    it "la misma persona ocupada en otra empresa del grupo es el mismo 409 de una hora ocupada, sin delatar la otra agenda" do
      person = create(:user)
      user_with_role("receptionist", world.organization, branch: world.branch_a1, user: person)
      with_tenant(world.organization) { professional.update!(user_id: person.id) }
      elsewhere = create_in(world.organization, :professional, company: world.company_b, user_id: person.id)
      their_customer = create_in(world.organization, :customer, company: world.company_b)
      create_in(world.organization, :appointment, professional: elsewhere, branch: world.branch_b1, customer: their_customer,
                                                  starts_at: Time.zone.parse(starts_at), ends_at: Time.zone.parse(starts_at) + 1.hour)

      reserve

      expect([ response.status, response.parsed_body["code"] ]).to eq([ 409, "appointments.slot_unavailable" ])
    end

    it "`reminders` que no son booleanos es un 400" do
      reserve(reminders: { whatsapp: "sí" })

      expect(response).to have_http_status(:bad_request)
    end
  end

  path "/api/public/v1/c/{slug}/appointments" do
    parameter name: :slug, in: :path, schema: { type: :string, pattern: "^[a-z0-9-]{3,40}$" }, required: true, description: "Slug público de la empresa"

    post "Reserva una cita desde la página pública" do
      tags "Reserva pública"
      description "Anónimo. Busca o crea el cliente por teléfono sin revelar si ya existía ni cambiar su nombre o su correo (solo completa un correo " \
                  "vacío), y reserva con `source = public_booking` el profesional concreto del hueco elegido. Exige `Idempotency-Key`. " \
                  "Toda puerta cerrada o dato del catálogo que no aplica responde el mismo 404. Límite: 5 por 10 minutos por IP y empresa."
      operationId "createPublicAppointment"
      consumes "application/json"
      produces "application/json", "application/problem+json"
      security []
      parameter name: :"Idempotency-Key", in: :header, schema: { type: :string, format: :uuid }, required: true, description: "UUID creado al entrar al paso de datos"
      parameter name: :body, in: :body, required: true, schema: { "$ref" => "#/components/schemas/PublicAppointmentInput" }

      let(:"Idempotency-Key") { key }
      let(:body) { attributes }

      response "201", "cita reservada" do
        schema type: :object, required: %w[data manage_token], additionalProperties: false,
               properties: { data: { "$ref" => "#/components/schemas/PublicAppointment" },
                             manage_token: { type: :string, description: "Token del enlace para ver, cambiar o cancelar la cita (sin los recordatorios)" } }

        run_test! do |response|
          expect(response.parsed_body["data"]).to include(
            "starts_at" => "2026-11-16T16:00:00Z", "ends_at" => "2026-11-16T16:45:00Z",
            "professional" => { "id" => professional.id, "display_name" => "Rosa Martínez" },
            "services" => [ { "id" => service.id, "name" => "Corte de dama", "duration_minutes" => 45, "price_minor" => 35_000 } ],
            "total" => { "amount_minor" => 35_000, "currency" => world.company_a.currency }
          )
        end
      end

      response "400", "petición mal formada: Idempotency-Key ausente o que no es un UUID (idempotency.key_required, idempotency.key_invalid), " \
                      "un campo obligatorio ausente, `service_ids` que no es una lista o repite servicios, o claves desconocidas (request.invalid, request.bad_request)" do
        let(:"Idempotency-Key") { "no-es-uuid" }

        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body).to include("code" => "idempotency.key_invalid") }
      end

      response "429", "más de 5 reservas en 10 minutos desde la misma IP para la misma empresa (rate_limit.exceeded)" do
        # Rate limiting is off in the test environment: it is turned on for this example only, with a limit of zero requests (the first one is already over it).
        around do |example|
          Rack::Attack.enabled = true
          Rack::Attack.reset!
          ENV["RATE_LIMIT_PUBLIC_BOOKING"] = "0"
          example.run
        ensure
          ENV.delete("RATE_LIMIT_PUBLIC_BOOKING")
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

      response "404", "slug desconocido, puerta cerrada o dato del catálogo que no aplica: siempre el mismo cuerpo" do
        let(:slug) { "no-existe-nunca" }

        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body).to include("code" => "resource.not_found") }
      end

      response "409", "la hora acaba de ocuparse" do
        let!(:taken) do
          other = create_in(world.organization, :customer, company: world.company_a)
          create_in(world.organization, :appointment, professional:, branch: world.branch_a1, customer: other,
                                                      starts_at: Time.utc(2026, 11, 16, 16), ends_at: Time.utc(2026, 11, 16, 16, 30))
        end

        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body).to include("code" => "appointments.slot_unavailable") }
      end

      response "422", "datos del visitante inválidos" do
        let(:visitor) { { full_name: "M", phone: "8877", email: "mal@" } }

        schema "$ref" => "#/components/schemas/ValidationProblem"

        run_test! do |response|
          expect(response.parsed_body["errors"].map { it.slice("field", "code") }).to contain_exactly(
            { "field" => "customer.full_name", "code" => "too_short" }, { "field" => "customer.phone", "code" => "invalid" },
            { "field" => "customer.email", "code" => "invalid" }
          )
        end
      end
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
