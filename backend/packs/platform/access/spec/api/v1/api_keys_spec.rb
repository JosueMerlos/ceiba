require "swagger_helper"

# rswag requires the `let` to be named like the header parameter.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup
RSpec.describe "API v1: claves de API" do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:organization_id) { organization.id }
  let(:owner) { user_with_role("org_owner", world) }
  let!(:signed_in) { sign_in(owner) }
  let("X-CSRF-Token") { signed_in.csrf_token }

  def self.data(schema) = { type: :object, required: %w[data], additionalProperties: false, properties: { data: schema } }
  def self.component(name) = { "$ref" => "#/components/schemas/#{name}" }

  def self.problem(status, description, component: "Problem", &block)
    response status, description do
      schema "$ref" => "#/components/schemas/#{component}"
      instance_eval(&block) if block
      run_test!
    end
  end

  def self.panel(description, write: true)
    tags "Claves de API"
    description(description)
    produces "application/json", "application/problem+json"
    security [ { cookieAuth: [] } ]
    return unless write

    consumes "application/json"
    parameter name: "X-CSRF-Token", in: :header, type: :string, required: true
  end

  path "/api/v1/organizations/{organization_id}/api_keys" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid

    get "Lista las claves de API activas" do
      panel "Exige `platform.api_key.manage`. No disponible en modo soporte.", write: false
      before { create_in(organization, :api_key) }

      response "200", "claves activas" do
        schema data(type: :array, items: component("ApiKey"))
        run_test!
      end
      problem("403", "sin el permiso") { let(:owner) { user_with_role("receptionist", world, branch: world.branch_a1) } }
    end

    post "Crea una clave de API" do
      panel "Exige `platform.api_key.manage` y 2FA activo. El token sale solo en esta respuesta. Como mucho 2 activas. No admite `Idempotency-Key`."
      parameter name: :body, in: :body, required: true, schema: {
        type: :object, required: %w[name scopes],
        properties: { name: { type: :string, maxLength: 60 }, scopes: { type: :array, items: { type: :string, enum: %w[read:appointments write:appointments] } } }
      }
      let(:body) { { name: "Sitio web", scopes: [ "read:appointments" ] } }

      response "201", "creada" do
        schema data(component("ApiKeyCreated"))
        run_test!
      end
      problem("409", "ya hay 2 activas") { before { 2.times { create_in(organization, :api_key) } } }
      problem("422", "datos no válidos o 2FA sin activar", component: "ValidationProblem") { let(:body) { super().merge(scopes: []) } }
    end
  end

  path "/api/v1/organizations/{organization_id}/api_keys/{id}/rotation" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid
    parameter name: :id, in: :path, type: :string, format: :uuid
    let(:id) { create_in(organization, :api_key).id }

    post "Rota una clave de API" do
      panel "Emite otra con el mismo nombre y permisos; la anterior sigue 7 días. Solo la única clave activa. Exige 2FA activo."

      response "201", "rotada" do
        schema data(component("ApiKeyCreated"))
        run_test!
      end
      problem("404", "no existe en esta organización") { let(:id) { SecureRandom.uuid_v7 } }
      problem("409", "ya no se puede rotar") { before { create_in(organization, :api_key) } }
    end
  end

  path "/api/v1/organizations/{organization_id}/api_keys/{id}" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid
    parameter name: :id, in: :path, type: :string, format: :uuid
    let(:id) { create_in(organization, :api_key).id }

    delete "Revoca una clave de API" do
      panel "Deja de funcionar en la siguiente petición."

      response("204", "revocada") { run_test! }
      problem("404", "no existe o ya no está activa") { let(:id) { SecureRandom.uuid_v7 } }
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup
