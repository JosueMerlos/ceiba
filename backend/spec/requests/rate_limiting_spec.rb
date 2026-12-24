require "rails_helper"

# Rate limiting layer 1: Rack::Attack before authentication and without touching the DB. Each rule runs with the clock
# frozen in a known window and the store reset.
RSpec.describe "Rate limiting (Rack::Attack)" do
  include_context "con endpoints de prueba de la API"
  include ActiveSupport::Testing::TimeHelpers

  # 12:00:01 UTC: 1 s into a 5 and 15 min window aligned with the epoch.
  let(:now) { Time.utc(2026, 11, 9, 12, 0, 1) }
  let(:ip) { "203.0.113.10" }

  around do |example|
    Rack::Attack.enabled = true
    Rack::Attack.reset!
    travel_to(now) { example.run }
  ensure
    Rack::Attack.reset!
    Rack::Attack.enabled = false
  end

  # A new address each time, so only the limit per origin can answer.
  def login(email: "persona-#{SecureRandom.hex(4)}@ceiba.test", from: ip)
    post "/api/v1/auth/login", params: { email:, password: "incorrecta" }, headers: { "REMOTE_ADDR" => from }, as: :json
  end

  def expect_rate_limited(retry_after:, limit:, code: "rate_limit.exceeded")
    expect(response).to have_http_status(:too_many_requests)
    expect(response.media_type).to eq("application/problem+json")
    expect(response.headers).to include("Retry-After" => retry_after.to_s, "RateLimit-Limit" => limit.to_s, "RateLimit-Remaining" => "0", "RateLimit-Reset" => retry_after.to_s)
    expect(response.parsed_body).to include("status" => 429, "code" => code, "request_id" => response.headers["X-Request-Id"])
  end

  describe "regla 2: login por IP (30 / 15 min)" do
    it "criterio 2: el 31º intento desde una IP responde 429 con Retry-After y RateLimit-*" do
      30.times do
        login
        expect(response).to have_http_status(:unauthorized)
      end

      login

      expect_rate_limited(retry_after: 899, limit: 30)
    end

    it "la ruta con extensión de formato (/login.json) no esquiva la regla: cuenta igual" do
      30.times { login }

      post "/api/v1/auth/login.json", params: { email: "ana@ceiba.test", password: "x" }, headers: { "REMOTE_ADDR" => ip }, as: :json

      expect_rate_limited(retry_after: 899, limit: 30)
    end

    it "las rutas de la API no admiten extensión de formato (/login.json no existe)" do
      Rack::Attack.enabled = false

      post "/api/v1/auth/login.json", params: { email: "ana@ceiba.test", password: "x" }, as: :json

      expect(response).to have_http_status(:not_found)
    end

    it "IPv6: las direcciones de un mismo /64 comparten límite (un cliente controla todo su /64)" do
      30.times { |n| login(from: "2001:db8:1:2::#{n + 1}") }

      login(from: "2001:db8:1:2:aaaa:bbbb:cccc:dddd")

      expect_rate_limited(retry_after: 899, limit: 30)
    end

    it "IPv6: otro /64 no se ve afectado" do
      31.times { |n| login(from: "2001:db8:1:2::#{n + 1}") }

      login(from: "2001:db8:1:3::1")

      expect(response).to have_http_status(:unauthorized)
    end

    it "otra IP no se ve afectada" do
      31.times { login }

      login(from: "203.0.113.11")

      expect(response).to have_http_status(:unauthorized)
    end

    it "la ventana siguiente vuelve a permitir intentos" do
      31.times { login }
      travel_to(now + 15.minutes)
      login

      expect(response).to have_http_status(:unauthorized)
    end

    it "el 429 también lleva las cabeceras de seguridad" do
      31.times { login }

      expect(response.headers["X-Content-Type-Options"]).to eq("nosniff")
    end
  end

  describe "regla 3: login por correo normalizado (10 / 15 min)" do
    it "el 11º intento sobre el mismo correo responde 429 aunque cambie la IP, sin distinguir mayúsculas ni espacios" do
      emails = [ "ana@ceiba.test", " ANA@ceiba.test", "Ana@Ceiba.test " ]
      10.times { |n| login(email: emails[n % 3], from: "198.51.100.#{n + 1}") }
      # The account's own lock answers from the sixth on: these requests still reach the app.
      expect(response.parsed_body["code"]).to eq("auth.locked")

      login(email: "ana@ceiba.test", from: "198.51.100.99")

      expect_rate_limited(retry_after: 899, limit: 10)
    end

    it "espacios o saltos de línea antes del JSON no esquivan la regla" do
      body = "  \n{\"email\":\"ana@ceiba.test\",\"password\":\"x\"}"
      10.times { |n| post "/api/v1/auth/login", params: body, headers: { "CONTENT_TYPE" => "application/json", "REMOTE_ADDR" => "198.51.100.#{n + 1}" } }

      post "/api/v1/auth/login", params: body, headers: { "CONTENT_TYPE" => "application/json", "REMOTE_ADDR" => "198.51.100.99" }

      expect_rate_limited(retry_after: 899, limit: 10)
    end

    it "un cuerpo de login de más de 4 KB (relleno para que no se lea el correo) se rechaza con 413 problem+json" do
      body = { email: "ana@ceiba.test", password: "x", relleno: "a" * 5000 }.to_json
      post "/api/v1/auth/login", params: body, headers: { "CONTENT_TYPE" => "application/json", "REMOTE_ADDR" => ip }

      expect(response).to have_http_status(:content_too_large)
      expect(response.media_type).to eq("application/problem+json")
      expect(response.parsed_body).to include("code" => "request.too_large")
    end

    it "otro correo no se ve afectado" do
      11.times { |n| login(from: "198.51.100.#{n + 1}") }

      login(email: "otra@ceiba.test", from: "198.51.100.200")

      expect(response).to have_http_status(:unauthorized)
    end

    it "un cuerpo que no es JSON válido no rompe la regla (lo rechaza la API como siempre)" do
      post "/api/v1/auth/login", params: "{no-json", headers: { "CONTENT_TYPE" => "application/json", "REMOTE_ADDR" => ip }

      expect(response).to have_http_status(:bad_request)
    end

    it "el correo no se guarda en claro en Redis (solo su huella)" do
      login
      keys = Rack::Attack.cache.store.redis.with { |redis| redis.keys("ratelimit:*") }

      expect(keys).not_to be_empty
      expect(keys.join).not_to include("ana@ceiba.test")
    end
  end

  describe "regla 1: catch-all por IP (600 / 5 min)" do
    it "la request 601 de una IP responde 429; las sondas de vida no cuentan" do
      600.times { get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip } }
      expect(response).to have_http_status(:unauthorized)
      get "/api/health", headers: { "REMOTE_ADDR" => ip }
      expect(response).to have_http_status(:ok)

      get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip }

      expect_rate_limited(retry_after: 299, limit: 600)
    end
  end

  describe "regla 8: 404/405 repetidos (10 / 5 min, bloqueo de 1 h)" do
    it "tras 10 respuestas 404 la IP queda bloqueada 1 h con 429 y Retry-After", :aggregate_failures do
      10.times do
        get "/api/v1/no-existe", headers: { "REMOTE_ADDR" => ip }
        expect(response).to have_http_status(:not_found)
      end

      get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip }

      expect(response).to have_http_status(:too_many_requests)
      expect(response.headers["Retry-After"]).to eq("3600")
      expect(response.parsed_body).to include("code" => "rate_limit.blocked")
    end

    it "los 405 cuentan igual" do
      10.times { delete "/api/health", headers: { "REMOTE_ADDR" => ip } }

      get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip }

      expect(response).to have_http_status(:too_many_requests)
    end

    it "el bloqueo dura una hora: pasada, la IP vuelve a pasar; otra IP nunca se vio afectada" do
      10.times { get "/api/v1/no-existe", headers: { "REMOTE_ADDR" => ip } }
      get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => "203.0.113.50" }
      expect(response).to have_http_status(:unauthorized)

      travel_to(now + 61.minutes)
      get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip }

      expect(response).to have_http_status(:unauthorized)
    end

    it "los 404 de NEGOCIO (recurso no encontrado, contexto inconsistente) no cuentan: solo las rutas inexistentes" do
      12.times do
        get "/api/v1/probes/missing_record", headers: { "REMOTE_ADDR" => ip }
        expect(response).to have_http_status(:not_found)
      end
      get "/api/v1/probes/inconsistent_context", headers: { "REMOTE_ADDR" => ip }

      get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip }

      expect(response).to have_http_status(:unauthorized)
    end

    it "los 404 del Access::RouteContextResolver real (empresa o sucursal fuera de alcance) tampoco cuentan" do
      Rack::Attack.enabled = false
      world = build_access_world
      manager = user_with_role("branch_manager", world, branch: world.branch_a1)
      sign_in(manager)
      Rack::Attack.enabled = true
      other_branch = "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/branches/#{world.branch_a2.id}"

      12.times do
        get other_branch, headers: { "REMOTE_ADDR" => ip }
        expect(response).to have_http_status(:not_found)
      end
      get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip }

      expect(response).to have_http_status(:ok)
    end

    it "9 respuestas 404 no bloquean" do
      9.times { get "/api/v1/no-existe", headers: { "REMOTE_ADDR" => ip } }

      get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip }

      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe "IP del cliente ilegible" do
    it "si resolver la IP lanza IpSpoofAttackError se usa la dirección del par en lugar de fallar con 500" do
      env = Rack::MockRequest.env_for("/api/health", "REMOTE_ADDR" => "198.51.100.7")
      env["action_dispatch.remote_ip"] = Class.new { def to_s = raise(ActionDispatch::RemoteIp::IpSpoofAttackError, "spoof") }.new

      expect(RateLimiting.ip(Rack::Attack::Request.new(env))).to eq("198.51.100.7")
    end
  end

  describe "store y tolerancia a fallos" do
    it "usa Redis con el namespace ratelimit:" do
      login

      expect(Rack::Attack.cache.store.redis.with { |redis| redis.keys("ratelimit:rack::attack:*") }).not_to be_empty
    end

    it "si Redis no responde la API sigue funcionando (el límite falla abierto, no cierra el login)" do
      original = Rack::Attack.cache.store
      Rack::Attack.cache.store = ActiveSupport::Cache::RedisCacheStore.new(url: "redis://127.0.0.1:1/15", namespace: "ratelimit", connect_timeout: 0.1)

      login

      expect(response).to have_http_status(:unauthorized)
    ensure
      Rack::Attack.cache.store = original
    end
  end

  describe "regla 10: archivos de marca por IP (300 / 1 min)" do
    def storage_file(from: ip)
      get "/api/storage/representations/proxy/firma/clave/logo.webp", headers: { "REMOTE_ADDR" => from }
    end

    it "la petición 301 de la misma IP responde 429 con Retry-After y RateLimit-*" do
      300.times { storage_file }
      expect(response).to have_http_status(:not_found)

      storage_file

      expect_rate_limited(retry_after: 59, limit: 300)
    end

    it "reconoce también la ruta con barras repetidas o codificadas, que el router resuelve igual" do
      paths = %w[/api//storage/x /api///storage/x /api/%73torage/x /api/storage/x]

      matches = paths.map { |path| RateLimiting.storage?(Rack::Request.new(Rack::MockRequest.env_for(path))) }

      expect(matches).to all(be(true))
    end

    it "otra IP no se ve afectada" do
      301.times { storage_file }

      storage_file(from: "203.0.113.11")

      expect(response).not_to have_http_status(:too_many_requests)
    end
  end

  describe "regla 5: disponibilidad pública por IP y empresa (60 / 1 min)" do
    def availability(slug: "mi-barberia", from: ip, suffix: "")
      get "/api/public/v1/c/#{slug}/availability#{suffix}", params: { branch_id: "x" }, headers: { "REMOTE_ADDR" => from }
    end

    it "la petición 61 del mismo IP y la misma empresa responde 429 con Retry-After y RateLimit-*" do
      60.times { availability }
      expect(response).to have_http_status(:not_found)

      availability

      expect_rate_limited(retry_after: 59, limit: 60)
    end

    it "otra empresa desde la misma IP no se ve afectada" do
      61.times { availability }

      availability(slug: "otra-barberia")

      expect(response).not_to have_http_status(:too_many_requests)
    end

    it "otra IP sobre la misma empresa no se ve afectada" do
      61.times { availability }

      availability(from: "203.0.113.11")

      expect(response).not_to have_http_status(:too_many_requests)
    end

    it "las variantes de la ruta (mayúsculas, barra final, codificada en porcentaje) comparten el contador: no abren otro" do
      slugs = [ "mi-barberia", "MI-Barberia", "mi%2Dbarberia", "%6Di-barberia" ]
      60.times { |n| availability(slug: slugs[n % 4], suffix: n.even? ? "" : "/") }

      availability(slug: "Mi-BARBERIA", suffix: "/")

      expect_rate_limited(retry_after: 59, limit: 60)
    end

    it "los espacios alrededor del slug (%20, %09) comparten el contador: el directorio los recorta y llegan a la misma empresa" do
      slugs = [ "mi-barberia", "%20mi-barberia", "mi-barberia%20", "mi-barberia%09", "%20Mi-Barberia%20" ]
      60.times { |n| availability(slug: slugs[n % slugs.size]) }

      availability(slug: "mi-barberia%09%20")

      expect_rate_limited(retry_after: 59, limit: 60)
    end

    it "HEAD cuenta en el mismo contador que GET: Rails lo enruta al mismo endpoint" do
      30.times { availability }
      30.times { head "/api/public/v1/c/mi-barberia/availability", params: { branch_id: "x" }, headers: { "REMOTE_ADDR" => ip } }

      availability

      expect_rate_limited(retry_after: 59, limit: 60)
    end

    it "la ventana siguiente vuelve a permitir peticiones" do
      61.times { availability }
      travel_to(now + 1.minute)

      availability

      expect(response).not_to have_http_status(:too_many_requests)
    end

    it "RATE_LIMIT_PUBLIC_AVAILABILITY sustituye el valor por defecto" do
      stub_const("ENV", ENV.to_h.merge("RATE_LIMIT_PUBLIC_AVAILABILITY" => "3"))
      3.times { availability }

      availability

      expect_rate_limited(retry_after: 59, limit: 3)
    end

    it "la página de reserva de la empresa (`GET /c/:slug`) cuenta en el mismo contador" do
      30.times { availability }
      30.times { |n| get "/api/public/v1/c/mi-barberia#{n.even? ? '' : '/'}", headers: { "REMOTE_ADDR" => ip } }

      get "/api/public/v1/c/Mi-Barberia", headers: { "REMOTE_ADDR" => ip }

      expect_rate_limited(retry_after: 59, limit: 60)
    end

    it "toda regla tiene límite en desarrollo (si no, `limit` lanza KeyError)" do
      expect(RateLimiting::DEVELOPMENT_LIMITS.keys).to match_array(RateLimiting::RULES.keys)
    end
  end

  describe "regla 6: crear una reserva pública por IP y empresa (5 / 10 min)" do
    def reserve(slug: "mi-barberia", from: ip, suffix: "")
      post "/api/public/v1/c/#{slug}/appointments#{suffix}", params: { branch_id: "x" }, headers: { "REMOTE_ADDR" => from }, as: :json
    end

    it "la sexta reserva del mismo IP y la misma empresa en 10 minutos responde 429 con Retry-After y RateLimit-*" do
      5.times { reserve }
      expect(response).not_to have_http_status(:too_many_requests)

      reserve

      expect_rate_limited(retry_after: 599, limit: 5)
    end

    it "otra empresa u otra IP no comparten el contador", :aggregate_failures do
      6.times { reserve }

      reserve(slug: "otra-barberia")
      expect(response).not_to have_http_status(:too_many_requests)
      reserve(from: "203.0.113.11")
      expect(response).not_to have_http_status(:too_many_requests)
    end

    it "las variantes de la ruta (mayúsculas, barra final, codificada) comparten el contador" do
      slugs = [ "mi-barberia", "MI-Barberia", "mi%2Dbarberia", "%20mi-barberia" ]
      5.times { |n| reserve(slug: slugs[n % 4], suffix: n.even? ? "" : "/") }

      reserve(slug: "Mi-BARBERIA", suffix: "/")

      expect_rate_limited(retry_after: 599, limit: 5)
    end

    it "consultar la disponibilidad no gasta reservas" do
      10.times { get "/api/public/v1/c/mi-barberia/availability", params: { branch_id: "x" }, headers: { "REMOTE_ADDR" => ip } }

      reserve

      expect(response).not_to have_http_status(:too_many_requests)
    end

    it "RATE_LIMIT_PUBLIC_BOOKING sustituye el valor por defecto" do
      stub_const("ENV", ENV.to_h.merge("RATE_LIMIT_PUBLIC_BOOKING" => "2"))
      2.times { reserve }

      reserve

      expect_rate_limited(retry_after: 599, limit: 2)
    end
  end

  describe "regla 11: cambios y disponibilidad desde un enlace firmado por IP y empresa (10 / 10 min)" do
    let(:token) { "abcDEF123_-abcDEF123_-abcDEF123_-abcDEF123" }

    def manage(verb = :post, action = "cancellation", slug: "mi-barberia", from: ip)
      send(verb, "/api/public/v1/c/#{slug}/manage/#{token}/#{action}", headers: { "REMOTE_ADDR" => from }, as: :json)
    end

    it "el cambio 11 del mismo IP y la misma empresa en 10 minutos responde 429, sumando cancelar, reprogramar y recordatorios" do
      4.times { manage }
      3.times { manage(:post, "reschedule") }
      3.times { manage(:put, "reminders/whatsapp") }
      expect(response).not_to have_http_status(:too_many_requests)

      manage(:delete, "reminders/email")

      expect_rate_limited(retry_after: 599, limit: 10)
    end

    # The link's availability runs the whole engine: someone who books once must not get more than the public page's budget.
    it "la disponibilidad del enlace cuenta en el mismo límite que sus cambios" do
      5.times { manage(:get, "availability") }
      5.times { manage }
      expect(response).not_to have_http_status(:too_many_requests)

      manage(:get, "availability")

      expect_rate_limited(retry_after: 599, limit: 10)
    end

    it "un HEAD a la disponibilidad (Rails lo enruta como GET) también cuenta" do
      10.times { manage(:head, "availability") }

      manage(:get, "availability")

      expect_rate_limited(retry_after: 599, limit: 10)
    end

    it "mirar la cita no gasta del límite, ni reservar gasta los del enlace", :aggregate_failures do
      12.times { get "/api/public/v1/c/mi-barberia/manage/#{token}", headers: { "REMOTE_ADDR" => ip } }
      5.times { post "/api/public/v1/c/mi-barberia/appointments", params: {}, headers: { "REMOTE_ADDR" => ip }, as: :json }

      manage

      expect(response).not_to have_http_status(:too_many_requests)
    end

    it "otra empresa no comparte el contador" do
      11.times { manage }

      manage(slug: "otra-barberia")

      expect(response).not_to have_http_status(:too_many_requests)
    end
  end

  describe "regla 7: webhook de WhatsApp por IP (600 / 1 min)" do
    def webhook(from: ip) = post "/api/webhooks/whatsapp", params: "{}", headers: { "REMOTE_ADDR" => from, "CONTENT_TYPE" => "application/json" }

    it "la petición 601 en un minuto responde 429" do
      600.times { webhook }
      expect(response).to have_http_status(:unauthorized)

      webhook

      expect_rate_limited(retry_after: 59, limit: 600)
    end

    it "no cuenta en el catch-all ni lo frena el catch-all: Meta envía ráfagas desde pocas IPs", :aggregate_failures do
      600.times { get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip } }
      webhook
      expect(response).to have_http_status(:unauthorized)

      Rack::Attack.reset!
      600.times { webhook }
      get "/api/v1/auth/session", headers: { "REMOTE_ADDR" => ip }
      expect(response).to have_http_status(:unauthorized)
    end

    it "una IP bloqueada por 404 repetidos sigue llegando al webhook" do
      10.times { get "/api/v1/no-existe", headers: { "REMOTE_ADDR" => ip } }

      webhook

      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe "límites por variable de entorno" do
    it "RATE_LIMIT_LOGIN_IP sustituye el valor por defecto" do
      stub_const("ENV", ENV.to_h.merge("RATE_LIMIT_LOGIN_IP" => "2"))
      2.times { login }

      login

      expect_rate_limited(retry_after: 899, limit: 2)
    end
  end

  it "con Rack::Attack desactivado (valor por defecto en test) no limita" do
    Rack::Attack.enabled = false

    10.times { |n| login(email: "persona#{n}@ceiba.test") }

    expect(response).to have_http_status(:unauthorized)
  end

  describe "regla 3 tras restablecer la contraseña" do
    let(:user) { create(:user, email: "ana@ceiba.test", password: "contraseña-segura-1") }

    it "quien acaba de restablecer entra aunque alguien siga fallando a propósito con su correo", :aggregate_failures do
      10.times { login(email: user.email, from: "198.51.100.1") }
      token = Identity::PasswordReset.issue!(user:).token
      post "/api/v1/auth/password-resets/confirmation", params: { token:, password: "otra-contraseña-larga" }, headers: { "REMOTE_ADDR" => ip }, as: :json
      expect(response).to have_http_status(:no_content)
      10.times { login(email: user.email, from: "198.51.100.2") }

      post "/api/v1/auth/login", params: { email: " ANA@ceiba.test", password: "otra-contraseña-larga" }, headers: { "REMOTE_ADDR" => ip }, as: :json

      expect(response).to have_http_status(:ok)
    end
  end

  describe "regla 2: variantes de la ruta de ingreso" do
    [ "/api/v1/auth/login/", "/api/v1//auth/login" ].each do |path|
      it "#{path} cuenta en el mismo contador" do
        30.times { login }

        post path, params: { email: "ana@ceiba.test", password: "x" }, headers: { "REMOTE_ADDR" => ip }, as: :json

        expect_rate_limited(retry_after: 899, limit: 30)
      end
    end
  end

  describe "regla 4: pedir restablecer la contraseña por IP (10 / 1 h)" do
    def ask(from: ip, path: "/api/v1/auth/password-resets")
      post path, params: { email: "ana@ceiba.test" }, headers: { "REMOTE_ADDR" => from }, as: :json
    end

    it "la undécima petición desde una IP responde 429, también en la confirmación", :aggregate_failures do
      10.times { ask }
      expect(response).to have_http_status(:accepted)

      post "/api/v1/auth/password-resets/confirmation", params: { token: "x", password: "y" }, headers: { "REMOTE_ADDR" => ip }, as: :json

      expect_rate_limited(retry_after: 3599, limit: 10)
    end

    it "una variante de la ruta no abre otro contador" do
      10.times { ask }

      ask(path: "/api/v1//auth/password-resets")

      expect_rate_limited(retry_after: 3599, limit: 10)
    end

    it "un cuerpo relleno de más de 4 KB responde 413 sin leerse" do
      post "/api/v1/auth/password-resets", params: { email: "ana@ceiba.test", pad: "x" * 5000 }, headers: { "REMOTE_ADDR" => ip }, as: :json

      expect(response).to have_http_status(:content_too_large)
    end
  end

  describe "regla 9: agentes vacíos o de escáneres" do
    def visit_with(agent, path = "/api/v1/auth/session")
      get path, headers: { "REMOTE_ADDR" => ip, "User-Agent" => agent }
    end

    [ "", "sqlmap/1.8#stable", "Mozilla/5.00 (Nikto/2.5.0)" ].each do |agent|
      it "bloquea #{agent.inspect}" do
        visit_with(agent)

        expect([ response.status, response.parsed_body["code"] ]).to eq([ 403, "request.blocked" ])
      end
    end

    it "deja pasar las sondas y el webhook de WhatsApp aunque no lleven agente", :aggregate_failures do
      visit_with("", "/api/health")
      expect(response).to have_http_status(:ok)

      visit_with("", "/api/webhooks/whatsapp")
      expect(response.parsed_body.to_h["code"]).not_to eq("request.blocked")
    end

    it "curl no está en la lista: es una herramienta legítima" do
      visit_with("curl/8.5.0")

      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe "superficie del operador" do
    let(:staff) { create(:platform_staff, :enrolled) }

    def platform_post(path, params, from: ip, csrf: nil)
      host!(StaffAuthenticationHelpers::HOST)
      post "/api/v1/platform/auth/#{path}", params:, as: :json,
        headers: { "REMOTE_ADDR" => from, "Origin" => StaffAuthenticationHelpers::ORIGIN, "X-CSRF-Token" => csrf }.compact
    end

    def platform_login(email: staff.email, from: ip, password: "incorrecta-12345")
      platform_post("login", { email:, password: }, from:)
      response.parsed_body.dig("data", "csrf_token")
    end

    it "el sexto login desde una IP responde 429, sin afectar al login del panel" do
      6.times { platform_login }

      expect_rate_limited(retry_after: 899, limit: 5)
      login
      expect(response).to have_http_status(:unauthorized)
    end

    it "la ruta con barras repetidas cuenta en el mismo contador" do
      5.times { platform_login }

      host!(StaffAuthenticationHelpers::HOST)
      post "/api//v1/platform//auth/login", params: { email: staff.email, password: "x" }, headers: { "REMOTE_ADDR" => ip }, as: :json

      expect(response).to have_http_status(:too_many_requests)
    end

    it "10 intentos por correo desde IP distintas y el siguiente responde 429" do
      10.times { |n| platform_login(from: "198.51.100.#{n}") }

      platform_login(from: "198.51.100.99")

      expect_rate_limited(retry_after: 899, limit: 10)
    end

    it "un sinónimo de JSON como Content-Type cuenta en el mismo contador por correo" do
      host!(StaffAuthenticationHelpers::HOST)
      11.times do |n|
        post "/api/v1/platform/auth/login", params: { email: staff.email, password: "incorrecta-12345" }.to_json,
          headers: { "REMOTE_ADDR" => "198.51.100.#{n}", "Origin" => StaffAuthenticationHelpers::ORIGIN, "CONTENT_TYPE" => "text/x-json" }
      end

      expect_rate_limited(retry_after: 899, limit: 10)
    end

    it "un correo que no es UTF-8 válido responde 400, no 500" do
      host!(StaffAuthenticationHelpers::HOST)
      post "/api/v1/platform/auth/login", params: "{\"email\":\"\xFF@ceiba.test\",\"password\":\"x\"}".b,
        headers: { "REMOTE_ADDR" => ip, "Origin" => StaffAuthenticationHelpers::ORIGIN, "CONTENT_TYPE" => "application/json" }

      expect(response).to have_http_status(:bad_request)
    end

    it "un login de más de 4 KB responde 413" do
      platform_login(password: "x" * 5000)

      expect(response).to have_http_status(:content_too_large)
    end

    it "10 códigos por IP cada 15 minutos" do
      11.times { platform_post("mfa", { totp_code: "000000" }) }

      expect_rate_limited(retry_after: 899, limit: 10)
    end

    it "10 códigos malos por operador, repartidos entre logins e IP, y el siguiente responde 429 aunque sea correcto" do
      attempts = 0
      tokens = Array.new(2) { |n| platform_login(from: "198.51.100.#{n}", password: StaffAuthenticationHelpers::PASSWORD) }
      csrf = tokens.last
      5.times { platform_post("mfa", { totp_code: "000000" }, from: "192.0.2.#{attempts += 1}", csrf:) }
      5.times { platform_post("mfa/enrollment/confirmation", { totp_code: "000000" }, from: "192.0.2.#{attempts += 1}", csrf:) }
      expect(response).to have_http_status(:conflict)

      platform_post("mfa", { totp_code: ROTP::TOTP.new(staff.totp_secret).at(Time.current) }, from: "192.0.2.200", csrf:)

      expect_rate_limited(retry_after: 900, limit: 10)
    end

    it "los 404 de Sidekiq y Flipper en el back-office no bloquean la IP; los de rutas inexistentes, sí" do
      host!(StaffAuthenticationHelpers::HOST)
      30.times { get "/sidekiq/stats", headers: { "REMOTE_ADDR" => ip } }
      get "/api/health", headers: { "REMOTE_ADDR" => ip }
      get "/no-existe", headers: { "REMOTE_ADDR" => ip }
      expect(response).to have_http_status(:not_found)

      10.times { get "/no-existe", headers: { "REMOTE_ADDR" => ip } }

      expect(response).to have_http_status(:too_many_requests)
    end

    it "en el host del panel el ingreso de operador no existe: ni 413 ni 429 propios, ni gasta su contador" do
      post "/api/v1/platform/auth/login", params: { email: staff.email, password: "x" * 5000 }, as: :json, headers: { "REMOTE_ADDR" => ip }
      expect(response).to have_http_status(:not_found)

      6.times { post "/api/v1/platform/auth/login", params: { email: staff.email, password: "x" }, as: :json, headers: { "REMOTE_ADDR" => ip } }
      expect(response).to have_http_status(:not_found)

      platform_login(from: "198.51.100.7")
      expect(response).to have_http_status(:unauthorized)
    end

    it "en el host del panel, /sidekiq sí cuenta" do
      11.times { get "/sidekiq", headers: { "REMOTE_ADDR" => ip } }

      expect(response).to have_http_status(:too_many_requests)
    end
  end

  describe "enlaces de invitación (30 / 15 min por IP)" do
    def open_link(path = "/api/v1/invitations/sin-punto", from: ip) = get(path, headers: { "REMOTE_ADDR" => from })

    it "el 121º responde 429, cuenten la variante de ruta que cuenten" do
      119.times { open_link }
      open_link("/api//v1/invitations/sin-punto")

      open_link("/api/v1/invitations/otro")

      expect_rate_limited(retry_after: 899, limit: 120)
    end

    it "no cuenta las invitaciones por id de una organización" do
      121.times { post("/api/v1/organizations/#{SecureRandom.uuid}/invitations", headers: { "REMOTE_ADDR" => ip }, as: :json) }

      expect(response).not_to have_http_status(:too_many_requests)
    end

    it "un token que no enruta como invitación no alimenta el bloqueo por rutas inexistentes" do
      11.times { open_link("/api/v1/invitations/0190a1b2-1111-7222-8333-444455556666.secreto") }

      expect(response).to have_http_status(:not_found)
      expect(response.parsed_body["code"]).to eq("invitation.not_found")
    end
  end
end
