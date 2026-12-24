require "swagger_helper"

# The customer's own appointment, by the signed link of its confirmation or reminder: anonymous, by the company's slug and
# the link's token. A link reaches ONE appointment; any link that does not work (unknown, used, expired, revoked, another
# company's) answers the same 404, and the token never leaves the request (not in the answer, not in the logs).
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
RSpec.describe "API pública v1: Mi cita (enlace firmado)" do
  include ActiveSupport::Testing::TimeHelpers

  let(:world) { build_access_world }
  let(:org) { world.organization }
  let(:company) { world.company_a }
  let(:slug) { company.slug }
  let(:branch) { world.branch_a1 }
  let(:service) { create_in(org, :service, company:, name: "Corte de dama", duration_minutes: 45, price_minor: 35_000) }
  let(:professional) { create_in(org, :professional, company:, display_name: "Rosa Martínez") }
  let(:customer) { create_in(org, :customer, company:, phone_e164: "+50588772210", email: "mariela@correo.com") }
  # Monday 16 Nov 2026, 10:00 in America/Managua.
  let(:starts_at) { Time.utc(2026, 11, 16, 16) }
  let(:now) { Time.utc(2026, 11, 11, 12) }
  let(:appointment) { book(starts_at) }
  let(:token) { issue(appointment) }
  let(:key) { SecureRandom.uuid }

  let!(:scenario) do
    with_tenant(org) { [ company, world.company_b ].each { |target| Modules::Enable.call(company: target, key: "appointments") } }
    create_in(org, :professional_branch_assignment, professional:, branch:)
    create_in(org, :professional_service, professional:, service:)
    with_tenant(org) { Appointments::WeeklySchedule.where(branch_id: branch.id, owner_type: "branch").delete_all }
    create_in(org, :weekly_schedule, branch:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
    create_in(org, :weekly_schedule, branch:, professional:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
  end

  before { travel_to now } # rubocop:disable RSpec/ScatteredSetup

  after { travel_back }

  def book(at, target_customer: customer)
    with_tenant(org) do
      Appointments::Book.call(company:, branch:, customer_id: target_customer.id, services: [ service ], source: "public_booking", starts_at: at,
                              professional: Appointments::Availability::ProfessionalChoice.of(professional), now:)
    end
  end

  def issue(target, origin: "message") = with_tenant(org) { Appointments::ManageLink.issue!(appointment: target, origin:, now:) }

  def manage_path(token = self.token, slug: self.slug) = "/api/public/v1/c/#{slug}/manage/#{token}"

  def write(verb, path, body: {}, key: self.key)
    headers = { "CONTENT_TYPE" => "application/json", "HTTP_USER_AGENT" => "Mozilla/5.0 (Android)" }
    headers["Idempotency-Key"] = key if key
    send(verb, path, params: body.to_json, headers:)
  end

  def status_of(target) = with_tenant(org) { target.reload.status }
  def problem = [ response.status, response.parsed_body.slice("code", "title", "status") ]

  describe "ver" do
    it "muestra la cita, la ventana y los recordatorios con el teléfono enmascarado, sin más datos del cliente", :aggregate_failures do
      get manage_path

      expect(response).to have_http_status(:ok)
      data = response.parsed_body["data"]
      expect(data).to include("id" => appointment.id, "status" => "scheduled", "starts_at" => "2026-11-16T16:00:00Z", "can_cancel" => true,
                              "can_reschedule" => true, "cancellation_window_hours" => 4, "changeable_until" => "2026-11-16T12:00:00Z")
      expect(data["reminders"]).to eq("phone" => "+505 •••• 2210", "offsets_minutes" => [ 1440, 120 ],
                                      "channels" => [ { "channel" => "whatsapp", "enabled" => false }, { "channel" => "email", "enabled" => false } ])
      expect(response.body).not_to match(/8877|mariela|correo\.com|Mariela/)
    end

    it "con un enlace de la respuesta de la reserva no muestra los recordatorios" do
      get manage_path(issue(appointment, origin: "booking"))

      expect(response.parsed_body["data"]["reminders"]).to be_nil
    end

    it "no escribe: el enlace sigue sin usar" do
      get manage_path

      expect(with_tenant(org) { Appointments::PublicToken.sole.used_at }).to be_nil
    end

    it "un enlace usado, vencido, revocado o desconocido responde el mismo 404, sin el token en el cuerpo", :aggregate_failures do
      used = issue(appointment)
      write(:post, "#{manage_path(used)}/cancellation")
      later = book(starts_at + 1.hour)
      expired = issue(later)
      revoked = issue(later)
      with_tenant(org) do
        Appointments::PublicToken.where(appointment_id: later.id).first.update_columns(expires_at: now - 1.minute)
        Appointments::PublicToken.where(appointment_id: later.id).last.update_columns(revoked_at: now)
      end

      answers = [ used, expired, revoked, SecureRandom.urlsafe_base64(32) ].map do |link|
        get manage_path(link)
        expect(response.body).not_to include(link)
        problem
      end

      expect(answers.uniq).to eq([ [ 404, { "code" => "public_link.invalid", "title" => answers.first.last["title"], "status" => 404 } ] ])
    end
  end

  describe "alcance de una cita" do
    it "el token de la cita A con el slug de otra empresa es 404" do
      get manage_path(slug: world.company_b.slug)

      expect(response).to have_http_status(:not_found)
    end

    it "no se puede apuntar a la cita B con el token de A agregando su id", :aggregate_failures do
      other = book(starts_at + 2.hours, target_customer: create_in(org, :customer, company:))

      write(:post, "#{manage_path}/cancellation", body: { appointment_id: other.id })
      expect(response).to have_http_status(:bad_request)
      write(:post, "#{manage_path}/reschedule", body: { appointment_id: other.id, starts_at: "2026-11-16T18:00:00Z", professional_id: professional.id })
      expect(response).to have_http_status(:bad_request)
      expect([ status_of(other), status_of(appointment) ]).to eq(%w[scheduled scheduled])
    end
  end

  describe "cancelar" do
    it "dentro de la ventana: cancelada por el cliente y el enlace deja de servir", :aggregate_failures do
      write(:post, "#{manage_path}/cancellation")

      expect(response).to have_http_status(:ok)
      expect(response.parsed_body["data"]).to include("status" => "cancelled", "can_cancel" => false)
      expect(with_tenant(org) { appointment.reload.attributes.slice("cancelled_by", "cancellation_reason") })
        .to eq("cancelled_by" => "customer", "cancellation_reason" => "customer_request")
      get manage_path
      expect(response).to have_http_status(:not_found)
    end

    it "repetir la misma petición con la misma clave devuelve la misma respuesta, aunque el enlace ya se usó", :aggregate_failures do
      write(:post, "#{manage_path}/cancellation")
      first = response.body

      write(:post, "#{manage_path}/cancellation")

      expect([ response.status, response.body, response.headers["Idempotency-Replayed"] ]).to eq([ 200, first, "true" ])
      expect(with_tenant(org) { Idempotency::Key.sole.principal_key }).to eq("public_token:#{with_tenant(org) { Appointments::PublicToken.sole.id }}")
    end

    it "con otra clave, el enlace ya usado es 404" do
      write(:post, "#{manage_path}/cancellation")
      write(:post, "#{manage_path}/cancellation", key: SecureRandom.uuid)

      expect(response).to have_http_status(:not_found)
    end

    it "fuera de la ventana: 422 outside_window y la cita sigue", :aggregate_failures do
      travel_to(starts_at - 2.hours) { write(:post, "#{manage_path}/cancellation") }

      expect(response).to have_http_status(:unprocessable_content)
      expect(response.parsed_body["code"]).to eq("appointments.outside_window")
      expect(status_of(appointment)).to eq("scheduled")
    end

    it "con la reserva pública apagada todavía se puede ver y cancelar" do
      with_tenant(org) { Modules::UpdateSettings.call(company:, key: "appointments", settings: { "public_booking_enabled" => false }) }

      write(:post, "#{manage_path}/cancellation")

      expect(response).to have_http_status(:ok)
    end
  end

  describe "reprogramar" do
    let(:new_start) { "2026-11-16T17:00:00Z" }

    it "crea la cita nueva y devuelve un enlace nuevo para seguir en la página", :aggregate_failures do
      write(:post, "#{manage_path}/reschedule", body: { starts_at: new_start, professional_id: professional.id })

      expect(response).to have_http_status(:created)
      body = response.parsed_body
      expect(body["data"]).to include("starts_at" => new_start, "status" => "scheduled")
      expect(body["manage_token"]).to match(/\A[A-Za-z0-9_-]{43}\z/)
      expect(body["manage_token"]).not_to eq(token)
      expect(status_of(appointment)).to eq("rescheduled")
    end

    it "la hora tomada es 409 y la cita sigue" do
      book(Time.utc(2026, 11, 16, 17), target_customer: create_in(org, :customer, company:))

      write(:post, "#{manage_path}/reschedule", body: { starts_at: new_start, professional_id: professional.id })

      expect([ response.status, response.parsed_body["code"], status_of(appointment) ]).to eq([ 409, "appointments.slot_unavailable", "scheduled" ])
    end

    it "con la reserva pública apagada no se ofrece cambiar: 404 en disponibilidad y en reprogramar", :aggregate_failures do
      with_tenant(org) { Modules::UpdateSettings.call(company:, key: "appointments", settings: { "public_booking_enabled" => false }) }

      get "#{manage_path}/availability", params: { professional_id: "any", from: "2026-11-16", to: "2026-11-16" }
      expect(response).to have_http_status(:not_found)
      write(:post, "#{manage_path}/reschedule", body: { starts_at: new_start, professional_id: professional.id })
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "disponibilidad para reprogramar" do
    it "son los huecos de los mismos servicios en la misma sucursal, con el profesional de la cita o cualquiera", :aggregate_failures do
      get "#{manage_path}/availability", params: { professional_id: professional.id, from: "2026-11-16", to: "2026-11-16" }

      expect(response).to have_http_status(:ok)
      starts = response.parsed_body["data"].map { Time.iso8601(it["starts_at"]) }
      expect(starts).to include(Time.utc(2026, 11, 16, 17))
      expect(starts).not_to include(starts_at)
    end

    it "otro profesional que no es el de la cita ni «cualquiera» es 404" do
      other = create_in(org, :professional, company:)
      create_in(org, :professional_branch_assignment, professional: other, branch:)

      get "#{manage_path}/availability", params: { professional_id: other.id, from: "2026-11-16", to: "2026-11-16" }

      expect(response).to have_http_status(:not_found)
    end
  end

  describe "con la organización suspendida" do
    before do
      token
      Tenancy::ChangeOrganizationStatus.suspend(organization_id: org.id, reason: "Terminó el piloto")
    end

    it "deja ver la cita, sin ofrecer reprogramar, con el teléfono de la sucursal", :aggregate_failures do
      get manage_path

      expect(response).to have_http_status(:ok)
      data = response.parsed_body["data"]
      expect(data).to include("id" => appointment.id, "can_cancel" => true, "can_reschedule" => false)
      expect(data.dig("branch", "phone_e164")).to eq(branch.phone_e164)
    end

    it "deja cancelar y retirar un recordatorio", :aggregate_failures do
      write(:delete, "#{manage_path}/reminders/whatsapp", key: SecureRandom.uuid)
      expect(response).to have_http_status(:ok)

      write(:post, "#{manage_path}/cancellation")
      expect(response).to have_http_status(:ok)
      expect(status_of(appointment)).to eq("cancelled")
    end

    it "rechaza reprogramar sin mover la cita ni gastar el enlace", :aggregate_failures do
      write(:post, "#{manage_path}/reschedule", body: { starts_at: "2026-11-16T17:00:00Z", professional_id: professional.id })

      expect(problem).to eq([ 422, { "code" => "appointments.organization_suspended", "status" => 422,
                                     "title" => "La reserva de este negocio está cerrada: comuníquese con el negocio" } ])
      expect(status_of(appointment)).to eq("scheduled")

      write(:post, "#{manage_path}/cancellation", key: SecureRandom.uuid)
      expect(response).to have_http_status(:ok)
    end

    it "un enlace inventado responde el 404 de siempre" do
      get manage_path("x" * 43)

      expect(problem.last["code"]).to eq("public_link.invalid")
    end

    it "la disponibilidad, la reserva y la marca siguen cerradas", :aggregate_failures do
      [ "#{manage_path}/availability?date=2026-11-16", "/api/public/v1/c/#{slug}", "/api/public/v1/c/#{slug}/availability", "/api/public/v1/c/#{slug}/branding" ].each do |path|
        get path

        expect(response).to have_http_status(:not_found), path
      end
    end

    it "una empresa inactiva sigue en 404" do
      with_tenant(org) { Tenancy::Company.find(company.id).update!(status: "inactive") }

      get manage_path

      expect(response).to have_http_status(:not_found)
    end
  end

  describe "recordatorios" do
    it "retirar y volver a activar WhatsApp registra el consentimiento con fuente self_service", :aggregate_failures do
      write(:put, "#{manage_path}/reminders/whatsapp")
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body["data"]["channels"]).to include({ "channel" => "whatsapp", "enabled" => true })

      write(:delete, "#{manage_path}/reminders/whatsapp", key: SecureRandom.uuid)
      expect(response.parsed_body["data"]["channels"]).to include({ "channel" => "whatsapp", "enabled" => false })
      consent = with_tenant(org) { Notifications::CustomerConsent.sole }
      expect(consent.attributes.slice("source", "revoke_source")).to eq("source" => "self_service", "revoke_source" => "self_service")
    end

    it "con un enlace de la respuesta de la reserva es 404" do
      write(:put, "#{manage_path(issue(appointment, origin: 'booking'))}/reminders/whatsapp")

      expect(response).to have_http_status(:not_found)
    end

    it "un canal desconocido es 404 (no hay tal ruta)" do
      write(:put, "#{manage_path}/reminders/sms")

      expect(response).to have_http_status(:not_found)
    end
  end

  path "/api/public/v1/c/{slug}/manage/{token}" do
    parameter name: :slug, in: :path, schema: { type: :string, pattern: "^[a-z0-9-]{3,40}$" }, required: true, description: "Slug público de la empresa"
    parameter name: :token, in: :path, schema: { type: :string, pattern: "^[A-Za-z0-9_-]{43}$" }, required: true,
              description: "Token del enlace firmado (nunca se registra)"

    get "Muestra la cita del enlace firmado" do
      tags "Reserva pública"
      description "Anónimo. Un enlace alcanza UNA cita. Desconocido, usado, vencido, revocado o de otra empresa: el mismo 404. Solo lectura."
      operationId "getManagedAppointment"
      produces "application/json", "application/problem+json"
      security []

      response "200", "la cita" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/ManagedAppointment" } }

        run_test! { |response| expect(response.parsed_body["data"]["id"]).to eq(appointment.id) }
      end

      response "404", "el enlace no sirve (public_link.invalid)" do
        let(:token) { SecureRandom.urlsafe_base64(32) }

        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("public_link.invalid") }
      end
    end
  end

  path "/api/public/v1/c/{slug}/manage/{token}/cancellation" do
    parameter name: :slug, in: :path, schema: { type: :string }, required: true
    parameter name: :token, in: :path, schema: { type: :string }, required: true

    post "Cancela la cita del enlace firmado" do
      tags "Reserva pública"
      description "Dentro de la ventana de la empresa (`cancellation_window_hours`) la cancela con `cancelled_by = customer`; el enlace queda usado. " \
                  "Exige `Idempotency-Key`."
      operationId "cancelManagedAppointment"
      produces "application/json", "application/problem+json"
      security []
      parameter name: :"Idempotency-Key", in: :header, schema: { type: :string }, required: true

      let(:"Idempotency-Key") { key }

      response "200", "cita cancelada" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/ManagedAppointment" } }

        run_test! { |response| expect(response.parsed_body["data"]["status"]).to eq("cancelled") }
      end

      response "422", "fuera de la ventana (appointments.outside_window)" do
        let(:now) { starts_at - 2.hours }

        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("appointments.outside_window") }
      end
    end
  end

  path "/api/public/v1/c/{slug}/manage/{token}/reschedule" do
    parameter name: :slug, in: :path, schema: { type: :string }, required: true
    parameter name: :token, in: :path, schema: { type: :string }, required: true

    post "Reprograma la cita del enlace firmado" do
      tags "Reserva pública"
      description "Mismos servicios y sucursal; `professional_id` es el de la cita o el del hueco elegido con «cualquiera». La cita actual sigue " \
                  "hasta que la nueva queda reservada. Devuelve la cita nueva y un enlace nuevo; el usado deja de servir. Exige `Idempotency-Key`."
      operationId "rescheduleManagedAppointment"
      consumes "application/json"
      produces "application/json", "application/problem+json"
      security []
      parameter name: :"Idempotency-Key", in: :header, schema: { type: :string }, required: true
      parameter name: :body, in: :body, required: true, schema: { "$ref" => "#/components/schemas/ManagedRescheduleInput" }

      let(:"Idempotency-Key") { key }
      let(:body) { { starts_at: "2026-11-16T17:00:00Z", professional_id: professional.id } }

      response "201", "cita nueva" do
        schema type: :object, required: %w[data manage_token], additionalProperties: false,
               properties: { data: { "$ref" => "#/components/schemas/ManagedAppointment" }, manage_token: { type: :string } }

        run_test! { |response| expect(response.parsed_body["data"]["starts_at"]).to eq("2026-11-16T17:00:00Z") }
      end

      response "422", "el negocio cerró la reserva (appointments.organization_suspended); ver y cancelar siguen disponibles" do
        schema "$ref" => "#/components/schemas/Problem"
        before { Tenancy::ChangeOrganizationStatus.suspend(organization_id: org.id, reason: "Fin del piloto") } # rubocop:disable RSpec/ScatteredSetup -- only this response needs it

        run_test! { |response| expect(response.parsed_body["code"]).to eq("appointments.organization_suspended") }
      end
    end
  end

  path "/api/public/v1/c/{slug}/manage/{token}/availability" do
    parameter name: :slug, in: :path, schema: { type: :string }, required: true
    parameter name: :token, in: :path, schema: { type: :string }, required: true

    get "Horas libres para reprogramar la cita del enlace firmado" do
      tags "Reserva pública"
      description "Los servicios y la sucursal son los de la cita. `professional_id`: el de la cita o `any`."
      operationId "getManagedAvailability"
      produces "application/json", "application/problem+json"
      security []
      parameter name: :professional_id, in: :query, schema: { type: :string }, required: true
      parameter name: :from, in: :query, schema: { type: :string, format: :date }, required: true
      parameter name: :to, in: :query, schema: { type: :string, format: :date }, required: true

      let(:professional_id) { "any" }
      let(:from) { "2026-11-16" }
      let(:to) { "2026-11-16" }

      response "200", "huecos libres" do
        schema type: :object, required: %w[data meta], additionalProperties: false, properties: {
          data: { type: :array, items: { "$ref" => "#/components/schemas/AvailabilitySlot" } },
          meta: {
            type: :object, required: %w[time_zone duration_minutes buffer_before_minutes buffer_after_minutes price step_minutes], additionalProperties: false,
            properties: {
              time_zone: { type: :string }, duration_minutes: { type: :integer }, buffer_before_minutes: { type: :integer },
              buffer_after_minutes: { type: :integer }, price: { "$ref" => "#/components/schemas/AvailabilityPrice" }, step_minutes: { type: :integer }
            }
          }
        }

        run_test! { |response| expect(response.parsed_body["data"]).to be_present }
      end
    end
  end

  path "/api/public/v1/c/{slug}/manage/{token}/reminders/{channel}" do
    parameter name: :slug, in: :path, schema: { type: :string }, required: true
    parameter name: :token, in: :path, schema: { type: :string }, required: true
    parameter name: :channel, in: :path, schema: { type: :string, enum: %w[whatsapp email] }, required: true

    let(:channel) { "whatsapp" }

    put "Vuelve a activar un canal de recordatorios desde el enlace firmado" do
      tags "Reserva pública"
      description "Solo con un enlace enviado al cliente (no con el de la respuesta de la reserva). Consentimiento con `source = self_service`. " \
                  "El correo exige que el cliente tenga correo. No gasta el enlace. Exige `Idempotency-Key`."
      operationId "enableManagedReminder"
      produces "application/json", "application/problem+json"
      security []
      parameter name: :"Idempotency-Key", in: :header, schema: { type: :string }, required: true

      let(:"Idempotency-Key") { key }

      response "200", "estado de los recordatorios" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/ManagedReminders" } }

        run_test! { |response| expect(response.parsed_body["data"]["channels"].first).to eq("channel" => "whatsapp", "enabled" => true) }
      end
    end

    delete "Retira un canal de recordatorios desde el enlace firmado" do
      tags "Reserva pública"
      description "Revoca el consentimiento con `revoke_source = self_service`. No gasta el enlace. Exige `Idempotency-Key`."
      operationId "disableManagedReminder"
      produces "application/json", "application/problem+json"
      security []
      parameter name: :"Idempotency-Key", in: :header, schema: { type: :string }, required: true

      let(:"Idempotency-Key") { key }

      response "200", "estado de los recordatorios" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/ManagedReminders" } }

        run_test! { |response| expect(response.parsed_body["data"]["channels"].first).to eq("channel" => "whatsapp", "enabled" => false) }
      end
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
