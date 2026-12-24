require "swagger_helper"

# rswag requires the `let` to be named like the header parameter (`X-CSRF-Token`).
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition

RSpec.describe "API v1: segundo paso del login y contraseña olvidada" do
  let(:password) { "contraseña-segura-1" }
  let(:user) { create(:user, email: "ana@ceiba.test", password:) }

  around do |example|
    flag = Rails.configuration.x.auth.second_factor_at_login
    resolver = Identity::SecondFactorRequirement.resolver
    Rails.configuration.x.auth.second_factor_at_login = true
    Identity::SecondFactorRequirement.resolver = ->(_user_id) { true }
    example.run
  ensure
    Rails.configuration.x.auth.second_factor_at_login = flag
    Identity::SecondFactorRequirement.resolver = resolver
  end

  # A right password and nothing else: returns the pending sign-in's CSRF token; its cookie stays in the jar.
  def start_sign_in
    post "/api/v1/auth/login", params: { email: user.email, password: }, as: :json
    response.parsed_body.dig("data", "csrf_token")
  end

  def enroll(token)
    post "/api/v1/auth/second-factor/enrollment", headers: { "X-CSRF-Token" => token }, as: :json
    response.parsed_body.dig("data", "secret_key")
  end

  def self.pending_step_docs
    tags "Autenticación"
    produces "application/json", "application/problem+json"
    security [ { cookieAuth: [] } ]
    parameter name: "X-CSRF-Token", in: :header, type: :string, required: true, description: "`csrf_token` del ingreso pendiente (`202` de `POST /auth/login`)"
  end

  path "/api/v1/auth/second-factor" do
    post "Completa el ingreso con un código" do
      pending_step_docs
      description "Código de la app (`totp_code`) o de respaldo (`backup_code`). Solo acepta la cookie del ingreso pendiente."
      consumes "application/json"
      parameter name: :body, in: :body, required: true, schema: {
        type: :object, properties: { totp_code: { type: :string }, backup_code: { type: :string } }
      }

      response "200", "sesión iniciada" do
        schema type: :object, properties: { data: { "$ref" => "#/components/schemas/AuthSession" } }, required: %w[data], additionalProperties: false
        let(:secret) do
          enrollment = Identity::UserTwoFactor.start(user_id: user.id, account: user.email)
          Identity::UserTwoFactor.confirm(user_id: user.id, code: ROTP::TOTP.new(enrollment.secret_key).at(Time.current - 30))
          enrollment.secret_key
        end
        let(:body) { { totp_code: ROTP::TOTP.new(secret).now } }
        let!("X-CSRF-Token") { secret && start_sign_in }

        run_test!
      end

      response "422", "código erróneo (`auth.totp_invalid`)" do
        schema "$ref" => "#/components/schemas/Problem"
        let(:body) { { totp_code: "000000" } }
        let!("X-CSRF-Token") { start_sign_in }

        run_test!
      end

      response "401", "sin ingreso pendiente o vencido (`auth.unauthenticated`)" do
        schema "$ref" => "#/components/schemas/Problem"
        let(:body) { { totp_code: "000000" } }
        let("X-CSRF-Token") { "0" * 64 }

        run_test!
      end
    end

    delete "Abandona el ingreso pendiente" do
      pending_step_docs
      description "Gasta el ingreso pendiente y borra la cookie."

      response "204", "abandonado" do
        let!("X-CSRF-Token") { start_sign_in }

        run_test!
      end
    end
  end

  path "/api/v1/auth/second-factor/enrollment" do
    post "Empieza a activar el segundo factor durante el ingreso" do
      pending_step_docs
      description "QR, clave y códigos de respaldo, una sola vez. Para quien debe tenerlo y todavía no lo tiene."

      response "200", "datos para la app de autenticación" do
        schema type: :object, properties: { data: { "$ref" => "#/components/schemas/TotpEnrollment" } }, required: %w[data], additionalProperties: false
        let!("X-CSRF-Token") { start_sign_in }

        run_test!
      end
    end
  end

  path "/api/v1/auth/second-factor/enrollment/confirmation" do
    post "Activa el segundo factor y abre la sesión" do
      pending_step_docs
      consumes "application/json"
      parameter name: :body, in: :body, required: true, schema: { type: :object, properties: { totp_code: { type: :string } }, required: %w[totp_code] }

      response "200", "sesión iniciada" do
        schema type: :object, properties: { data: { "$ref" => "#/components/schemas/AuthSession" } }, required: %w[data], additionalProperties: false
        let!("X-CSRF-Token") { start_sign_in }
        let(:body) { { totp_code: ROTP::TOTP.new(enroll(public_send("X-CSRF-Token"))).now } }

        run_test!
      end
    end
  end

  path "/api/v1/auth/password-resets" do
    post "Pide un enlace para restablecer la contraseña" do
      tags "Autenticación"
      description "Responde igual haya cuenta o no. El enlace llega por correo, dura 1 hora y sirve una vez."
      consumes "application/json"
      parameter name: :body, in: :body, required: true, schema: { type: :object, properties: { email: { type: :string, format: :email } }, required: %w[email] }

      response "202", "recibido" do
        let(:body) { { email: "nadie@ceiba.test" } }

        run_test!
      end
    end
  end

  path "/api/v1/auth/password-resets/lookup" do
    post "Dice para qué cuenta es un enlace" do
      tags "Autenticación"
      description "No gasta el enlace."
      consumes "application/json"
      produces "application/json", "application/problem+json"
      parameter name: :body, in: :body, required: true, schema: { type: :object, properties: { token: { type: :string } }, required: %w[token] }

      response "200", "cuenta del enlace" do
        schema type: :object, properties: { data: { type: :object, properties: { email: { type: :string } }, required: %w[email] } }, required: %w[data]
        let(:body) { { token: Identity::PasswordReset.issue!(user:).token } }

        run_test!
      end

      response "422", "enlace inservible (`auth.reset_link_invalid`)" do
        schema "$ref" => "#/components/schemas/Problem"
        let(:body) { { token: "no-existe" } }

        run_test!
      end
    end
  end

  path "/api/v1/auth/password-resets/confirmation" do
    post "Fija la contraseña nueva" do
      tags "Autenticación"
      description "No abre sesión: cierra las que hubiera y la persona vuelve a ingresar."
      consumes "application/json"
      produces "application/problem+json"
      parameter name: :body, in: :body, required: true, schema: {
        type: :object, properties: { token: { type: :string }, password: { type: :string, format: :password, minLength: 12 } }, required: %w[token password]
      }

      response "204", "contraseña cambiada" do
        let(:body) { { token: Identity::PasswordReset.issue!(user:).token, password: "otra-contraseña-larga" } }

        run_test!
      end

      response "422", "enlace inservible (`auth.reset_link_invalid`), contraseña corta (`validation.failed`) o filtrada (`auth.password_breached`)" do
        schema "$ref" => "#/components/schemas/Problem"
        let(:body) { { token: "no-existe", password: "otra-contraseña-larga" } }

        run_test!
      end
    end
  end
end

# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition
