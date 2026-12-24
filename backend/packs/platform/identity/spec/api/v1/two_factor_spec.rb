require "swagger_helper"

# rswag requires the `let` to be named like the header parameter.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup
RSpec.describe "API v1: segundo factor del panel" do
  let(:user) { create(:user, password: "una clave bien larga") }
  let!(:signed_in) { sign_in(user, password: "una clave bien larga") }
  let("X-CSRF-Token") { signed_in.csrf_token }

  def self.problem(status, description, component: "Problem", &block)
    response status, description do
      schema "$ref" => "#/components/schemas/#{component}"
      instance_eval(&block) if block
      run_test!
    end
  end

  def self.two_factor_operation(description)
    tags "Sesión"
    description(description)
    consumes "application/json"
    produces "application/json", "application/problem+json"
    security [ { cookieAuth: [] } ]
    parameter name: "X-CSRF-Token", in: :header, type: :string, required: true
  end

  path "/api/v1/auth/totp" do
    post "Inicia la activación del 2FA" do
      two_factor_operation "Exige la contraseña actual. El secreto y los códigos de respaldo salen una sola vez."
      parameter name: :body, in: :body, required: true, schema: { type: :object, required: %w[password], properties: { password: { type: :string } } }
      let(:body) { { password: "una clave bien larga" } }

      response "200", "QR, clave y códigos de respaldo" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: {
          data: { type: :object, required: %w[qr_svg secret_key backup_codes], additionalProperties: false,
                  properties: { qr_svg: { type: :string }, secret_key: { type: :string }, backup_codes: { type: :array, items: { type: :string } } } }
        }
        run_test!
      end
      problem("409", "ya está activo") { before { enable_two_factor(user) } }
      problem("422", "contraseña incorrecta") { let(:body) { { password: "otra clave distinta" } } }
    end
  end

  path "/api/v1/auth/totp/confirmation" do
    post "Confirma la activación del 2FA" do
      two_factor_operation "Un código de la app lo deja activo."
      parameter name: :body, in: :body, required: true, schema: { type: :object, required: %w[totp_code], properties: { totp_code: { type: :string } } }
      let(:secret) { Identity::UserTwoFactor.start(user_id: user.id, account: user.email).secret_key }
      let(:body) { { totp_code: ROTP::TOTP.new(secret).now } }

      response("204", "activado") { run_test! }
      problem("422", "sin iniciar o código incorrecto") { let(:body) { { totp_code: "000000" } } }
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup
