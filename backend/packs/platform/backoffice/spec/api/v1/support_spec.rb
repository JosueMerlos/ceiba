require "swagger_helper"

# rswag requires the `let` to be named like the header parameter.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup, RSpec/EmptyLineAfterHook

# Contract of support mode on the panel's host.
RSpec.describe "API v1: modo soporte" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }
  let(:csrf) { sign_in_staff(staff) }
  let(:setup) { new_support_organization }
  let(:grant_id) { create_grant(self, csrf, setup[:organization].id) }
  let(:code) { handoff_token(self, csrf, grant_id) }
  let(:support) do
    redeem(self, code)
    response.parsed_body["data"]
  end

  def self.data(component) = { type: :object, properties: { data: { "$ref" => "#/components/schemas/#{component}" } }, required: %w[data], additionalProperties: false }

  def self.problem(status, description, component: "Problem", &block)
    response status, description do
      schema "$ref" => "#/components/schemas/#{component}"
      instance_eval(&block)
      run_test!
    end
  end

  def self.support_headers(csrf: false)
    tags "Soporte"
    produces "application/json", "application/problem+json"
    parameter name: "X-Ceiba-Support-Grant", in: :header, type: :string, required: true, description: "`grant_id` de la sesión de soporte"
    parameter name: "X-CSRF-Token", in: :header, type: :string, required: true if csrf
  end

  path "/api/v1/support/session" do
    post "Canjea el código de traspaso por una sesión de soporte" do
      tags "Soporte"
      consumes "application/json"
      produces "application/json", "application/problem+json"
      parameter name: :body, in: :body, required: true, schema: { type: :object, properties: { handoff_token: { type: :string } }, required: %w[handoff_token] }
      let(:body) { { handoff_token: code } }

      response "201", "cookie de soporte puesta" do
        schema data("SupportSession")
        before do
          body
          host!("www.example.com")
        end

        run_test!
      end

      problem("404", "código usado, vencido o inventado") { let(:body) { { handoff_token: "inventado" } } }
    end

    get "La sesión de soporte actual" do
      support_headers
      let("X-Ceiba-Support-Grant") { support["grant_id"] }

      response "200", "sesión vigente" do
        schema data("SupportSession")
        run_test!
      end

      problem("403", "terminó (`platform.support_grant_expired`)") do
        let("X-Ceiba-Support-Grant") do
          support
          SecureRandom.uuid_v7
        end
      end
    end

    delete "Sale del modo soporte y revoca el acceso" do
      support_headers(csrf: true)
      let("X-Ceiba-Support-Grant") { support["grant_id"] }
      let("X-CSRF-Token") { support["csrf_token"] }

      response("204", "cerrada") { run_test! }

      problem("403", "token CSRF inválido") { let("X-CSRF-Token") { "otro" } }
    end
  end

  path "/api/v1/support/customers/{customer_id}/contact" do
    parameter name: :customer_id, in: :path, type: :string, format: :uuid

    post "Muestra el teléfono o el correo de un cliente" do
      support_headers(csrf: true)
      consumes "application/json"
      parameter name: :body, in: :body, required: true, schema: {
        type: :object, properties: { fields: { type: :array, items: { type: :string, enum: %w[phone_e164 email] }, minItems: 1 } }, required: %w[fields]
      }
      let(:customer_id) { create_in(setup[:organization], :customer, company: setup[:company]).id }
      let("X-Ceiba-Support-Grant") { support["grant_id"] }
      let("X-CSRF-Token") { support["csrf_token"] }
      let(:body) { { fields: [ "phone_e164" ] } }

      response "200", "solo los campos pedidos; queda auditado" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: {
          data: { type: :object, additionalProperties: false, properties: { phone_e164: { type: :string }, email: { type: :string, nullable: true } } }
        }
        run_test!
      end

      problem("404", "no es un cliente de la organización") { let(:customer_id) { SecureRandom.uuid_v7 } }
      problem("422", "campos no válidos (`platform.support_fields_invalid`)") { let(:body) { { fields: [ "notes" ] } } }
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup, RSpec/EmptyLineAfterHook
