require "rails_helper"

# DENY BY DEFAULT: every route requires a session except an explicit, commented and MINIMAL allowlist. This spec walks
# ALL the router's routes (not a hand-kept controller list): a new route without `skip_authentication!` answers 401 and
# passes; one left open by mistake breaks here.
RSpec.describe "Autenticación obligatoria por defecto (deny by default)" do
  # Routes that do NOT require a session, with the reason. Adding one here is a security decision: reviewed in the PR.
  let(:public_routes) do
    {
      "POST /api/v1/auth/password-resets" => "pedir el enlace para restablecer la contraseña: quien lo usa no puede entrar; responde igual haya cuenta o no y la limita Rack::Attack",
      "POST /api/v1/auth/password-resets/confirmation" => "fijar la contraseña nueva: la credencial es el token del enlace (solo su SHA-256 en la BD), de un uso; la limita Rack::Attack",
      "POST /api/v1/auth/password-resets/lookup" => "de quién es un enlace de restablecer: la credencial es el token del enlace, que no se gasta",
      "GET /api/health" => "sonda de vida del proxy/Docker: infraestructura, no devuelve datos",
      "GET /api/ready" => "sonda de disponibilidad (BD, Redis): infraestructura",
      "GET /api/v1/invitations/:token" => "enlace de invitación: la credencial es el token (solo su SHA-256 en la BD, redactado de logs y Sentry); la limita Rack::Attack",
      "POST /api/v1/invitations/:token/accept" => "enlace de invitación: la credencial es el token (solo su SHA-256 en la BD, redactado de logs y Sentry); la limita Rack::Attack; con sesión la resuelve y exige CSRF",
      "GET /api/public/v1/c/:slug" => "página de reserva pública: anónima por diseño, sin datos de clientes ni contactos de profesionales; revalida con ETag y la limita Rack::Attack (regla 5)",
      "GET /api/public/v1/c/:slug/availability" => "disponibilidad de la reserva pública: anónima por diseño, sin PII; el módulo, la empresa y la reserva pública se comprueban en el controlador y la limita Rack::Attack",
      "POST /api/public/v1/c/:slug/appointments" => "reserva pública: anónima por diseño, exige Idempotency-Key, no devuelve datos del cliente; el módulo, la empresa y la reserva pública se comprueban en el controlador y la limita Rack::Attack (regla 6)",
      "GET /api/public/v1/c/:slug/manage/:token" => "enlace firmado de una sola cita: anónimo por diseño, el token (solo su SHA-256 en la BD, nunca en los logs) es la credencial; solo lectura, sin datos del cliente salvo una pista enmascarada",
      "GET /api/public/v1/c/:slug/manage/:token/availability" => "enlace firmado de una sola cita: anónimo por diseño, el token (solo su SHA-256 en la BD, nunca en los logs) es la credencial; solo huecos libres de los servicios y la sucursal de esa cita",
      "POST /api/public/v1/c/:slug/manage/:token/cancellation" => "enlace firmado de una sola cita: anónimo por diseño, el token (solo su SHA-256 en la BD, nunca en los logs) es la credencial; dentro de la ventana de la empresa, exige Idempotency-Key y la limita Rack::Attack (regla 9)",
      "POST /api/public/v1/c/:slug/manage/:token/reschedule" => "enlace firmado de una sola cita: anónimo por diseño, el token (solo su SHA-256 en la BD, nunca en los logs) es la credencial; dentro de la ventana, exige Idempotency-Key y la limita Rack::Attack (regla 9)",
      "PUT /api/public/v1/c/:slug/manage/:token/reminders/:channel" => "enlace firmado de una sola cita: anónimo por diseño, el token (solo su SHA-256 en la BD, nunca en los logs) es la credencial enviado al cliente; reactiva un canal, exige Idempotency-Key y la limita Rack::Attack (regla 9)",
      "DELETE /api/public/v1/c/:slug/manage/:token/reminders/:channel" => "enlace firmado de una sola cita: anónimo por diseño, el token (solo su SHA-256 en la BD, nunca en los logs) es la credencial enviado al cliente; retira un canal, exige Idempotency-Key y la limita Rack::Attack (regla 9)",
      "GET /api/public/v1/c/:slug/branding" => "marca pública de la empresa para la página de reserva: anónima por diseño, solo colores, textos y URLs de imágenes; revalida con ETag y la limita Rack::Attack",
      "GET /api/storage/representations/proxy/:signed_blob_id/:variation_key/*filename" => "variantes de imagen de la marca ya procesadas: públicas por diseño (las ve la página de reserva); URL firmada, nunca procesa ni escribe, y es la única ruta de archivos",
      "GET /api/webhooks/whatsapp" => "verificación de la suscripción de Meta: anónima por diseño, solo devuelve el desafío con el verify token correcto",
      "POST /api/webhooks/whatsapp" => "webhook de Meta: anónimo por diseño, exige la firma HMAC del cuerpo con el app secret (401 sin ella) y la limita Rack::Attack (regla 7)",
      "POST /api/v1/support/session" => "canje del código de traspaso de soporte (un solo uso, 60 s): es la entrada al modo soporte; protegido por Origin",
      "POST /api/v1/auth/login" => "es la puerta de entrada: aún no hay sesión; protegido por Origin y, en M0.13, por rate limit",
      "POST /api/v1/platform/auth/login" => "puerta de entrada del operador, solo en el host del back-office: protegido por Origin y por rate limit",
      # Rswag mounts TWO engines at /api/docs (UI and contract) and their subroutes (/api/docs/v1.yaml, assets) do not
      # appear in the app's route table, so this spec does not walk them: public by design and only present where
      # Api::Docs.enabled? (development, test, staging); in production the route does not exist.
      "GET /api/docs" => "Swagger UI y contrato: solo existen en desarrollo, test y staging (Api::Docs.enabled?)"
    }
  end

  let(:routes) do
    Rails.application.routes.routes.map do |route|
      { verb: route.verb.presence || "GET", path: route.path.spec.to_s.sub("(.:format)", ""), engine: route.verb.blank? }
    end
  end

  # Rack apps mounted for operators: no controller to inherit from.
  let(:operator_mounts) { [ "/sidekiq", "/flipper" ] }

  # Operator routes, told apart by what their controller inherits, not by their path.
  let(:platform_routes) do
    Rails.application.routes.routes.filter_map do |route|
      klass = "#{route.defaults[:controller].to_s.camelize}Controller".safe_constantize
      next unless klass && klass < Api::Platform::BaseController

      { verb: route.verb.presence || "GET", path: route.path.spec.to_s.sub("(.:format)", ""), klass:, action: route.defaults[:action] }
    end
  end

  def concrete(path) = path.gsub(%r{/[:*]\w+}, "/0198f0a0-0000-7000-8000-000000000000")

  def label(route) = "#{route[:verb]} #{route[:path]}"

  it "todas las rutas, salvo la allowlist, responden 401 sin sesión" do
    platform = platform_routes.map { |route| label(route) }
    protected_routes = routes.reject do |route|
      public_routes.key?(label(route)) || platform.include?(label(route)) || operator_mounts.include?(route[:path])
    end
    expect(protected_routes).not_to be_empty

    offenders = protected_routes.filter_map do |route|
      process(route[:verb].downcase, concrete(route[:path]))
      "#{label(route)} -> #{response.status}" unless response.status == 401
    end

    expect(offenders).to be_empty
  end

  # The operator's surface never says 401: without a session it does not exist. A plain 404 is not enough, since a
  # missing record also answers 404.
  describe "superficie del operador" do
    def offenders(routes)
      routes.filter_map do |route|
        host!(StaffAuthenticationHelpers::HOST)
        process(route[:verb].downcase, concrete(route[:path]))
        "#{label(route)} -> #{response.status} #{response.parsed_body['code']}" unless
          [ response.status, response.parsed_body["code"] ] == [ 404, "route.not_found" ]
      end
    end

    def protected_platform_routes = platform_routes.reject { |route| public_routes.key?(label(route)) }

    it "todas sus rutas, salvo la allowlist, responden el 404 uniforme sin sesión" do
      expect(protected_platform_routes).not_to be_empty
      expect(offenders(protected_platform_routes)).to be_empty
    end

    it "Sidekiq y Flipper están montados y sin sesión no existen" do
      expect(routes.map { _1[:path] }).to include(*operator_mounts)

      statuses = operator_mounts.map do |path|
        host!(StaffAuthenticationHelpers::HOST)
        get path
        response.status
      end

      expect(statuses).to eq([ 404, 404 ])
    end

    it "las acciones que piden menos que una sesión completa o responden 403 son EXACTAMENTE estas" do
      declared = platform_routes.map { _1[:klass] }.uniq.flat_map do |klass|
        klass.platform_auth_endpoints.map { |action, session| [ "#{klass.controller_path}##{action}", session ] }
      end

      expect(declared.to_h).to eq(
        "api/platform/backoffice/sessions#create" => :none, "api/platform/backoffice/sessions#destroy" => :full,
        "api/platform/backoffice/sessions#show" => :full,
        "api/platform/backoffice/mfa#create" => :pending, "api/platform/backoffice/mfa_enrollments#create" => :pending,
        "api/platform/backoffice/mfa_enrollments#confirm" => :pending
      )
    end

    it "con una sesión pendiente solo responden las que la declaran" do
      start_staff_sign_in(create(:platform_staff, :enrolled))
      closed = protected_platform_routes.reject { _1[:klass].platform_auth_endpoints[_1[:action]] == :pending }

      expect(offenders(closed)).to be_empty
    end
  end

  it "ninguna ruta de ActiveStorage escribe (serían subidas sin sesión): solo existe el GET del proxy de representaciones, bajo /api/storage" do
    storage = routes.select { |route| route[:path].match?(%r{active_storage|/storage/}) }

    expect(storage.map { |route| label(route) }).to eq([ "GET /api/storage/representations/proxy/:signed_blob_id/:variation_key/*filename" ])
    expect(routes.map { |route| route[:path] }).not_to include(a_string_starting_with("/rails/active_storage"))
  end

  it "la allowlist no tiene entradas obsoletas: cada una corresponde a una ruta real" do
    existing = routes.map { |route| label(route) }

    expect(public_routes.keys - existing).to be_empty
  end

  # A provider webhook answers 401 on a bad signature, but never the missing-session 401.
  it "cada ruta pública responde sin sesión (nunca el 401 de falta de sesión)" do
    public_routes.each_key do |entry|
      verb, path = entry.split(" ", 2)
      next if path == "/api/docs" # engine-mounted route: docs_spec covers it

      process(verb.downcase, path, params: (verb == "POST" ? {} : nil), as: :json)
      session_denied = response.status == 401 && response.parsed_body["code"] == "auth.unauthenticated"
      expect(session_denied).to be(false), "#{entry} respondió 401 por falta de sesión"
    end
  end

  context "con una ruta nueva que hereda de Api::BaseController y NO declara skip_authentication!" do
    include_context "con endpoints de prueba de la API"

    it "responde 401 sin sesión, con problem+json" do
      get "/api/v1/probes/guarded"

      expect(response).to have_http_status(:unauthorized)
      expect(response.parsed_body).to include("code" => "auth.unauthenticated")
    end
  end

  it "el endpoint de ejemplo de organizaciones exige sesión" do
    get "/api/v1/organizations/#{create(:organization).id}"

    expect(response).to have_http_status(:unauthorized)
  end
end
