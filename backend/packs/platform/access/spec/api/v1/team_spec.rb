require "swagger_helper"

# rswag requires the `let` to be named like the header parameter.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup
RSpec.describe "API v1: equipo de la organización" do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:organization_id) { organization.id }
  let(:owner) { user_with_role("org_owner", world) }
  let(:person) { user_with_role("receptionist", world, branch: world.branch_a1) }
  let(:membership_id) { with_tenant(organization) { Access::Membership.find_by!(user_id: person.id).id } }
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

  def self.team_operation(description, write: true)
    tags "Equipo"
    description(description)
    produces "application/json", "application/problem+json"
    security [ { cookieAuth: [] } ]
    return unless write

    consumes "application/json"
    parameter name: "X-CSRF-Token", in: :header, type: :string, required: true
  end

  path "/api/v1/organizations/{organization_id}/members" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid

    get "Lista el equipo" do
      team_operation "Exige `platform.membership.read`; trae solo lo que alcanza quien mira.", write: false

      response "200", "personas, invitaciones pendientes y roles que puede dar" do
        schema data("Team")
        before do
          person
          invite!(organization:, by: owner, branch_id: world.branch_a1.id)
        end

        run_test!
      end

      problem("403", "sin el permiso") { let(:owner) { user_with_role("receptionist", world, branch: world.branch_a1) } }
    end
  end

  path "/api/v1/organizations/{organization_id}/memberships/{id}" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid
    parameter name: :id, in: :path, type: :string, format: :uuid
    let(:id) { membership_id }

    patch "Cambia un acceso" do
      team_operation "Exige `platform.membership.manage` y poder dar el rol que tiene y el que recibe. El del dueño no cambia."
      parameter name: :body, in: :body, required: true, schema: {
        type: :object, required: %w[role_key],
        properties: { role_key: { type: :string }, company_id: { type: :string, format: :uuid }, branch_id: { type: :string, format: :uuid } }
      }
      let(:body) { { role_key: "professional", branch_id: world.branch_a1.id } }

      response "200", "cambiado" do
        schema data("TeamMembership")
        run_test!
      end

      problem("404", "fuera del alcance de quien mira") { let(:id) { SecureRandom.uuid_v7 } }
      problem("422", "es el dueño") { let(:id) { with_tenant(organization) { Access::Membership.find_by!(user_id: owner.id).id } } }
    end

    delete "Quita un acceso" do
      team_operation "Quita solo ese acceso; los demás de la persona siguen."

      response("204", "quitado") { run_test! }
      problem("404", "fuera del alcance de quien mira") { let(:id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/organizations/{organization_id}/ownership_transfer" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid

    post "Transfiere la propiedad" do
      team_operation "Solo el dueño, con el nombre de la organización y un código de su 2FA. El anterior queda como administrador."
      parameter name: :body, in: :body, required: true, schema: {
        type: :object, required: %w[user_id organization_name totp_code],
        properties: { user_id: { type: :string, format: :uuid }, organization_name: { type: :string }, totp_code: { type: :string } }
      }
      let!(:secret) { enable_two_factor(owner) }
      let(:body) { { user_id: person.id, organization_name: organization.name, totp_code: ROTP::TOTP.new(secret).now } }

      response("200", "transferida") { run_test! }
      problem("422", "nombre, código o receptor no válidos") { let(:body) { super().merge(organization_name: "Otra") } }
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup
