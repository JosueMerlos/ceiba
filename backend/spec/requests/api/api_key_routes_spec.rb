require "rails_helper"

# DENY BY DEFAULT for API keys: a key with every scope walks ALL the router's routes. Only the ones listed here answer it,
# and none of their answers carries a customer's data.
# rubocop:disable RSpec/MultipleMemoizedHelpers -- the booking world, the key and the paths.
RSpec.describe "Rutas que aceptan una clave de API" do
  include ActiveSupport::Testing::TimeHelpers

  before { travel_to Time.utc(2026, 11, 11, 12) }

  let(:booking) { build_bookable_world }
  let(:world) { booking.world }
  let(:organization) { world.organization }
  let(:key) { issue_api_key(organization) }

  # Literal on purpose: opening a route to keys is a security decision, reviewed here.
  let(:open_to_keys) do
    %w[
      api/v1/appointments/appointments#index api/v1/appointments/appointments#create
      api/v1/appointments/appointment_transitions#confirm api/v1/appointments/appointment_transitions#check_in
      api/v1/appointments/appointment_transitions#complete api/v1/appointments/appointment_transitions#no_show
      api/v1/appointments/appointment_transitions#cancel api/v1/appointments/appointment_transitions#reschedule
      api/v1/appointments/services#index api/v1/appointments/services#show
    ]
  end

  # Not controllers of the API base: a key is no credential there.
  let(:outside_the_api) do
    [
      "GET /api/health", "GET /api/ready", # infrastructure probes: no data
      "GET /api/storage/representations/proxy/:signed_blob_id/:variation_key/*filename" # public branding images, signed URL
    ]
  end
  # Operator consoles (rack apps behind a route constraint that refuses a Bearer) and the docs, absent in production.
  let(:mounts) { [ "/sidekiq", "/flipper", "/api/docs" ] }

  let(:routes) do
    Rails.application.routes.routes.map do |route|
      controller = route.defaults[:controller].to_s
      { verb: route.verb.presence || "GET", path: route.path.spec.to_s.sub("(.:format)", ""), klass: "#{controller.camelize}Controller".safe_constantize,
        action: route.defaults[:action].to_s, id: "#{controller}##{route.defaults[:action]}" }
    end
  end

  def label(route) = "#{route[:verb]} #{route[:path]}"
  def api_routes = routes.select { it[:klass] && it[:klass] < Api::BaseController }
  def platform_routes = routes.select { it[:klass] && it[:klass] < Api::Platform::BaseController }

  def concrete(path)
    path.gsub(":slug", world.company_a.slug).gsub(":channel", "email").gsub(%r{[:*]\w+}) { "0198f0a0-0000-7000-8000-000000000000" }
  end

  it "las rutas que declaran aceptar claves son exactamente estas" do
    declared = api_routes.select { it[:klass].api_key_actions.include?(it[:action]) }.map { it[:id] }.uniq

    expect(declared).to match_array(open_to_keys)
  end

  it "el contrato ofrece la clave en esas mismas operaciones y en ninguna otra" do
    document = YAML.safe_load_file(Rails.root.join("openapi/v1.yaml"))
    offered = document.fetch("paths").flat_map do |path, item|
      item.select { |_verb, operation| operation.is_a?(Hash) && operation["security"]&.include?("bearerAuth" => []) }
          .map { |verb, _operation| "#{verb.upcase} #{path.gsub(/\{[^}]+\}/, '{}')}" }
    end
    opened = api_routes.select { open_to_keys.include?(it[:id]) }.map { "#{it[:verb]} #{it[:path].gsub(/:\w+/, '{}')}" }

    expect(offered).to match_array(opened.uniq)
    expect(document.dig("components", "securitySchemes", "bearerAuth")).to include("type" => "http", "scheme" => "bearer")
  end

  it "toda ruta está clasificada" do
    unclassified = routes - api_routes - platform_routes
    unclassified.reject! { |route| outside_the_api.include?(label(route)) || mounts.include?(route[:path]) }

    expect(unclassified.map { label(it) }).to eq([])
  end

  it "todas las demás rutas de la API responden 403 api_key.not_allowed" do
    closed = api_routes.reject { open_to_keys.include?(it[:id]) }
    expect(closed.size).to be > 80

    offenders = closed.filter_map do |route|
      process(route[:verb].downcase, concrete(route[:path]), headers: key.headers)
      "#{label(route)} -> #{response.status} #{response.parsed_body['code']}" unless [ response.status, response.parsed_body["code"] ] == [ 403, "api_key.not_allowed" ]
    end

    expect(offenders).to eq([])
  end

  it "las de la plataforma responden el 404 uniforme, con la cookie de staff presente" do
    sign_in_staff(create(:platform_staff, :enrolled))
    host!(StaffAuthenticationHelpers::HOST)

    offenders = platform_routes.filter_map do |route|
      process(route[:verb].downcase, concrete(route[:path]), headers: key.headers)
      "#{label(route)} -> #{response.status}" unless response.status == 404 && response.parsed_body["code"] == "route.not_found"
    end

    expect(platform_routes).not_to be_empty
    expect(offenders).to eq([])
  end

  describe "las abiertas, con datos reales de un cliente reconocible" do
    let(:base) { "/api/v1/organizations/#{organization.id}/companies/#{world.company_a.id}/appointments" }
    let(:branch) { "#{base}/branches/#{world.branch_a1.id}" }
    let(:appointment_keys) do
      %w[id branch_id professional_id resource_id status source lock_version rescheduled_from_id cancelled_by cancellation_reason starts_at ends_at
         services total_price_minor currency]
    end
    let(:service_keys) do
      %w[id name duration_minutes buffer_before_minutes buffer_after_minutes price_minor currency active position category created_at updated_at archived_at]
    end
    let(:bodies) { [] }

    def call(verb, path, params: nil, idempotency: SecureRandom.uuid)
      headers = key.headers.merge("Idempotency-Key" => idempotency)
      process(verb, path, params:, headers:, as: (params ? :json : nil))
      bodies << response.body
      response
    end

    def body_of(response) = response.parsed_body.fetch("data")
    def at(hour) = "2026-11-16T#{format('%02d', hour)}:00:00-06:00"

    def request_booking(hour, **extra)
      call(:post, "#{branch}/appointments", params: { customer_id: booking.customer.id, service_ids: [ booking.service.id ],
                                                     professional_id: booking.professional.id, starts_at: at(hour) }.merge(extra))
    end

    def booked(hour) = body_of(request_booking(hour).tap { expect(it).to have_http_status(:created) })

    def expect_no_customer_data
      secrets = [ *ApiKeyHelpers::CUSTOMER_SECRETS.values, booking.customer.id ]
      expect(bodies.join).not_to include(*secrets)
    end

    it "crear, listar y cambiar de estado devuelven solo los campos de la cita", :aggregate_failures do
      created = booked(9)
      expect(created.keys).to match_array(appointment_keys)

      confirmed = body_of(call(:post, "#{branch}/appointments/#{created['id']}/confirm"))
      arrived = body_of(call(:post, "#{branch}/appointments/#{created['id']}/check_in"))
      done = body_of(call(:post, "#{branch}/appointments/#{created['id']}/complete"))
      missed = booked(10)
      cancelled = booked(11)
      moved = booked(12)
      cancel = body_of(call(:post, "#{branch}/appointments/#{cancelled['id']}/cancel", params: { reason: "customer_request" }))
      reschedule = body_of(call(:post, "#{branch}/appointments/#{moved['id']}/reschedule", params: { starts_at: at(14) }))
      agenda = body_of(call(:get, "#{branch}/appointments?from=2026-11-16&to=2026-11-16"))
      travel_to Time.utc(2026, 11, 16, 23)
      no_show = body_of(call(:post, "#{branch}/appointments/#{missed['id']}/no_show"))

      [ confirmed, arrived, done, cancel, reschedule, no_show, *agenda ].each { expect(it.keys).to match_array(appointment_keys) }
      expect_no_customer_data
    end

    it "los errores tampoco los traen", :aggregate_failures do
      first = booked(9)
      expect(request_booking(9)).to have_http_status(:conflict)
      expect(request_booking(20)).not_to have_http_status(:success)
      expect(call(:post, "#{branch}/appointments/#{first['id']}/complete")).to have_http_status(:conflict)

      expect_no_customer_data
    end

    it "una repetición con la misma Idempotency-Key devuelve la misma cita, sin datos del cliente", :aggregate_failures do
      params = { customer_id: booking.customer.id, service_ids: [ booking.service.id ], professional_id: booking.professional.id, starts_at: at(9) }
      first = body_of(call(:post, "#{branch}/appointments", params:, idempotency: "repetida"))
      again = body_of(call(:post, "#{branch}/appointments", params:, idempotency: "repetida"))

      expect(again).to eq(first)
      expect(first.keys).to match_array(appointment_keys)
    end

    it "no acepta notas: 400 y no crea nada", :aggregate_failures do
      expect(request_booking(9, notes: "cualquiera")).to have_http_status(:bad_request)
      expect(request_booking(9, notes: nil)).to have_http_status(:bad_request)
      expect(with_tenant(organization) { Appointments::Appointment.count }).to eq(0)
    end

    it "guarda quién creó la cita y lo audita como la clave", :aggregate_failures do
      id = booked(9).fetch("id")

      with_tenant(organization) do
        expect(Appointments::Appointment.find(id)).to have_attributes(created_by_type: "api_key", created_by_id: key.id, source: "panel")
        expect(Audit::Event.where(auditable_id: id).pluck(:actor_type, :actor_id).uniq).to eq([ [ "api_key", key.id ] ])
      end
    end

    it "lista y muestra los servicios", :aggregate_failures do
      list = body_of(call(:get, "#{base}/services"))
      one = body_of(call(:get, "#{base}/services/#{booking.service.id}"))

      [ *list, one ].each { expect(it.keys).to match_array(service_keys) }
    end

    it "con sesión, la cita sigue trayendo el cliente" do
      id = booked(9).fetch("id")
      sign_in(user_with_role("receptionist", world, branch: world.branch_a1))

      get "#{branch}/appointments/#{id}"

      expect(response.parsed_body["data"]).to include("customer_id" => booking.customer.id)
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
