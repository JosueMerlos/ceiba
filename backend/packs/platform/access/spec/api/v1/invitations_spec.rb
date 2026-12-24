require "swagger_helper"

# rswag requires the `let` to be named like the header parameter.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup
RSpec.describe "API v1: invitaciones" do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:organization_id) { organization.id }
  let(:owner) { user_with_role("org_owner", world) }
  let!(:signed_in) { sign_in(owner) }
  let("X-CSRF-Token") { signed_in.csrf_token }

  def self.data(component) = { type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/#{component}" } } }

  def self.problem(status, description, component: "Problem", &block)
    response status, description do
      schema "$ref" => "#/components/schemas/#{component}"
      instance_eval(&block) if block
      run_test!
    end
  end

  def self.panel_write(description)
    tags "Invitaciones"
    description(description)
    consumes "application/json"
    produces "application/json", "application/problem+json"
    security [ { cookieAuth: [] } ]
    parameter name: "X-CSRF-Token", in: :header, type: :string, required: true
  end

  path "/api/v1/organizations/{organization_id}/invitations" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid

    post "Invita a una persona a un rol" do
      panel_write "Exige `platform.membership.invite` en el destino; solo da roles inferiores al propio. Vence a los 7 días."
      parameter name: :body, in: :body, required: true, schema: {
        type: :object, required: %w[email full_name role_key],
        properties: { email: { type: :string }, full_name: { type: :string }, role_key: { type: :string },
                      company_id: { type: :string, format: :uuid }, branch_id: { type: :string, format: :uuid } }
      }
      let(:body) { { email: "nueva@ceiba.test", full_name: "Persona Nueva", role_key: "receptionist", branch_id: world.branch_a1.id } }

      response "201", "creada" do
        schema data("Invitation")
        run_test!
      end

      problem("403", "sin el permiso en el destino") { let(:owner) { user_with_role("receptionist", world, branch: world.branch_a1) } }
      problem("409", "ya hay una pendiente o ya tiene el rol") do
        before { invite!(organization:, by: owner, branch_id: world.branch_a1.id) }
      end
      problem("422", "datos no válidos", component: "ValidationProblem") { let(:body) { super().merge(email: "no-es-correo") } }
    end
  end

  path "/api/v1/organizations/{organization_id}/invitations/{id}" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid
    parameter name: :id, in: :path, type: :string, format: :uuid
    let(:id) { invite!(organization:, by: owner, branch_id: world.branch_a1.id).first.id }

    delete "Revoca una invitación" do
      panel_write "Deja inservible su enlace."

      response("204", "revocada") { run_test! }
      problem("404", "no existe en esta organización") { let(:id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/organizations/{organization_id}/invitations/{id}/resend" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid
    parameter name: :id, in: :path, type: :string, format: :uuid
    let(:id) { invite!(organization:, by: owner, branch_id: world.branch_a1.id).first.id }

    post "Reenvía una invitación" do
      panel_write "Envía un enlace nuevo, invalida el anterior y renueva el plazo."

      response "200", "reenviada" do
        schema data("Invitation")
        run_test!
      end
      problem("409", "ya no está pendiente") do
        before { delete "/api/v1/organizations/#{organization_id}/invitations/#{id}", headers: signed_in.csrf_headers }
      end
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup
