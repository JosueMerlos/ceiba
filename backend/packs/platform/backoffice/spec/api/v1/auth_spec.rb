require "swagger_helper"

# rswag requires the `let` to be named like the header parameter (`X-CSRF-Token`).
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers

# Contract of the operator's sign-in. Every route exists only on the back-office host.
RSpec.describe "API v1: sesión de plataforma" do
  before do
    travel_to(Time.utc(2026, 1, 15, 12, 0, 10))
    host!(StaffAuthenticationHelpers::HOST)
  end

  let(:staff) { create(:platform_staff, :enrolled) }
  let("Origin") { StaffAuthenticationHelpers::ORIGIN }

  def self.data(component) = { type: :object, properties: { data: { "$ref" => "#/components/schemas/#{component}" } }, required: %w[data], additionalProperties: false }

  def self.problem(status, description, component: "Problem", &block)
    response status, description do
      schema "$ref" => "#/components/schemas/#{component}"
      instance_eval(&block)
      run_test!
    end
  end

  def self.browser_headers(csrf: true)
    parameter name: "Origin", in: :header, type: :string, required: false, description: "Debe ser el origen del back-office"
    parameter name: "X-CSRF-Token", in: :header, type: :string, required: true if csrf
  end

  def self.code_body(properties)
    consumes "application/json"
    parameter name: :code, in: :body, required: true, schema: { type: :object, properties: }
  end

  path "/api/v1/platform/auth/login" do
    post "Primer paso: correo y contraseña" do
      tags "Plataforma"
      consumes "application/json"
      produces "application/json", "application/problem+json"
      browser_headers(csrf: false)
      parameter name: :credentials, in: :body, required: true, schema: {
        type: :object, properties: { email: { type: :string, format: :email }, password: { type: :string, format: :password } }, required: %w[email password]
      }
      let(:credentials) { { email: staff.email, password: StaffAuthenticationHelpers::PASSWORD } }

      response "200", "contraseña aceptada; entrega una sesión PENDIENTE" do
        schema data("PlatformPendingSession")
        run_test!
      end

      problem "401", "credenciales inválidas (`auth.invalid_credentials`)" do
        let(:credentials) { { email: staff.email, password: "otra-contraseña-larga" } }
      end

      problem("403", "`Origin` ajeno (`auth.origin_forbidden`)") { let("Origin") { "https://evil.example" } }

      problem("400", "faltan el correo o la contraseña", component: "ValidationProblem") { let(:credentials) { { email: staff.email } } }
    end
  end

  path "/api/v1/platform/auth/mfa" do
    post "Segundo paso: código de la aplicación o de respaldo" do
      tags "Plataforma"
      description "Se envía `totp_code` o `backup_code`, nunca ambos."
      produces "application/json", "application/problem+json"
      security [ { platformCookieAuth: [] } ]
      browser_headers
      code_body(totp_code: { type: :string }, backup_code: { type: :string })
      let("X-CSRF-Token") { start_staff_sign_in(staff) }
      let(:code) { { totp_code: totp_code(staff) } }

      response "200", "sesión completa, con cookie nueva" do
        schema data("PlatformSession")
        run_test!
      end

      problem("400", "ninguno o los dos códigos") { let(:code) { {} } }
      problem("403", "token CSRF inválido") do
        let("X-CSRF-Token") do
          start_staff_sign_in(staff)
          "otro"
        end
      end
      problem("404", "sin sesión pendiente") { let("X-CSRF-Token") { "x" } }
      problem("422", "código no válido (`platform.mfa_code_invalid`)") { let(:code) { { totp_code: "000000" } } }
    end
  end

  path "/api/v1/platform/auth/mfa/enrollment" do
    post "Genera el secreto y los códigos de respaldo" do
      tags "Plataforma"
      produces "application/json", "application/problem+json"
      security [ { platformCookieAuth: [] } ]
      browser_headers
      let(:staff) { create(:platform_staff) }
      let("X-CSRF-Token") { start_staff_sign_in(staff) }

      response "200", "QR, clave y códigos" do
        schema data("PlatformEnrollment")
        run_test!
      end

      problem("404", "sin sesión pendiente") { let("X-CSRF-Token") { "x" } }
      problem("409", "el segundo factor ya está activo (`platform.mfa_already_enabled`)") { let(:staff) { create(:platform_staff, :enrolled) } }
    end
  end

  path "/api/v1/platform/auth/mfa/enrollment/confirmation" do
    post "Activa el segundo factor con un código" do
      tags "Plataforma"
      produces "application/json", "application/problem+json"
      security [ { platformCookieAuth: [] } ]
      browser_headers
      code_body(totp_code: { type: :string })
      let(:staff) { create(:platform_staff) }
      let("X-CSRF-Token") do
        csrf = start_staff_sign_in(staff)
        staff_post("mfa/enrollment", csrf:)
        csrf
      end
      let(:code) { { totp_code: ROTP::TOTP.new(staff.reload.totp_secret).at(Time.current) } }

      response "200", "activado; sesión completa" do
        schema data("PlatformSession")
        # The secret only exists once the token (which enrolls) has been evaluated.
        let(:code) do
          send("X-CSRF-Token")
          { totp_code: ROTP::TOTP.new(staff.reload.totp_secret).at(Time.current) }
        end
        run_test!
      end

      problem("400", "falta `totp_code`") { let(:code) { {} } }
      problem("404", "sin sesión pendiente") do
        let("X-CSRF-Token") { "x" }
        let(:code) { { totp_code: "000000" } }
      end
      problem("409", "ya activo") do
        let(:staff) { create(:platform_staff, :enrolled) }
        let("X-CSRF-Token") { start_staff_sign_in(staff) }
        let(:code) { { totp_code: "000000" } }
      end
      problem("422", "código no válido") { let(:code) { { totp_code: "abc" } } }
    end
  end

  path "/api/v1/platform/auth/session" do
    get "Sesión de operador actual" do
      tags "Plataforma"
      produces "application/json", "application/problem+json"
      security [ { platformCookieAuth: [] } ]

      response "200", "la sesión vigente" do
        schema data("PlatformSession")
        let!(:signed_in) { sign_in_staff(staff) }
        run_test!
      end

      response "404", "sin sesión completa (también con una pendiente)" do
        schema "$ref" => "#/components/schemas/Problem"
        run_test!
      end
    end
  end

  path "/api/v1/platform/auth/logout" do
    delete "Cierra la sesión de operador" do
      tags "Plataforma"
      produces "application/problem+json"
      security [ { platformCookieAuth: [] } ]
      browser_headers
      let("X-CSRF-Token") { sign_in_staff(staff) }

      response "204", "sesión revocada" do
        run_test!
      end

      problem "403", "token CSRF inválido" do
        let("X-CSRF-Token") do
          sign_in_staff(staff)
          "otro"
        end
      end

      problem("404", "sin sesión") { let("X-CSRF-Token") { "x" } }
    end
  end
end

# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
