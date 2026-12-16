require "swagger_helper"

# Editing a branch: name, address and phone. The branch comes from the ROUTE (resolved within the route's company, so a branch
# of another company or organization is a 404) and the permission is `platform.branch.update` at the branch's scope, which a
# branch role lacks (403). The time zone is chosen only when creating: sending it is a 422 on `time_zone`.
# rswag requires the `let` to be named like the header parameter (`X-CSRF-Token`).
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
RSpec.describe "API v1: edición de sucursales" do
  let(:world) { build_access_world }
  let(:organization_id) { world.organization.id }
  let(:company_id) { world.company_a.id }
  let(:id) { world.branch_a1.id }
  let("X-CSRF-Token") { signed_in.csrf_token }
  let(:body) { { name: "Sucursal Centro Norte", address: "De la Rotonda El Güegüense, 2 c. al sur", phone_e164: "+50522701234" } }

  def stored(branch = world.branch_a1) = with_tenant(world.organization) { Tenancy::Directory.branches.find(branch.id) }

  single_schema = { type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/Branch" } } }

  path "/api/v1/organizations/{organization_id}/companies/{company_id}/branches/{id}" do
    parameter name: :organization_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :company_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :id, in: :path, schema: { type: :string, format: :uuid }, required: true, description: "ID de la sucursal"

    patch "Edita el nombre, la dirección y el teléfono de una sucursal" do
      tags "Sucursales"
      description "Exige `platform.branch.update` en la sucursal. Solo cambia lo enviado: `name`, `address` y `phone_e164` (E.164); " \
                  "`address` o `phone_e164` vacíos o `null` los borran. La zona horaria solo se elige al crear: enviar `time_zone` " \
                  "responde 422 con el campo `time_zone`, y una clave que el esquema no declara, 422 con esa clave. Un nombre vacío o un teléfono que no es E.164 responden 422 con su campo."
      consumes "application/json"
      produces "application/json", "application/problem+json"
      security [ { cookieAuth: [] } ]
      parameter name: "X-CSRF-Token", in: :header, type: :string, required: true, description: "`csrf_token` de la sesión (login o GET /auth/session)"
      parameter name: :body, in: :body, required: true, schema: { "$ref" => "#/components/schemas/BranchUpdate" }

      response "200", "el company_manager cambia nombre, dirección y teléfono" do
        let!(:signed_in) { sign_in(user_with_role("company_manager", world, company: world.company_a)) }
        schema single_schema

        run_test! do |response|
          expect(response.parsed_body["data"]).to include("id" => world.branch_a1.id, "name" => "Sucursal Centro Norte",
                                                          "address" => "De la Rotonda El Güegüense, 2 c. al sur", "phone_e164" => "+50522701234")
          expect(stored).to have_attributes(name: "Sucursal Centro Norte", address: "De la Rotonda El Güegüense, 2 c. al sur", phone_e164: "+50522701234")
        end
      end

      %w[org_owner org_admin].each do |role|
        response "200", "el #{role} edita la sucursal" do
          let!(:signed_in) { sign_in(user_with_role(role, world)) }
          schema single_schema

          run_test! { expect(stored.name).to eq("Sucursal Centro Norte") }
        end
      end

      response "401", "sin sesión válida" do
        let!(:signed_in) { Struct.new(:csrf_token).new("sin-sesion") }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { expect(stored.name).not_to eq("Sucursal Centro Norte") }
      end

      %w[branch_manager receptionist professional].each do |role|
        response "403", "el #{role} de esa sucursal no puede editarla y nada cambia" do
          let!(:signed_in) { sign_in(user_with_role(role, world, branch: world.branch_a1)) }
          schema "$ref" => "#/components/schemas/Problem"

          run_test! do |response|
            expect(response.parsed_body["code"]).to eq("access.forbidden")
            expect(stored).to have_attributes(name: world.branch_a1.name, address: world.branch_a1.address, phone_e164: world.branch_a1.phone_e164)
          end
        end
      end

      response "404", "una sucursal de la empresa hermana pedida por la ruta de la empresa propia" do
        let!(:signed_in) { sign_in(user_with_role("company_manager", world, company: world.company_a)) }
        let(:id) { world.branch_b1.id }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { expect(stored(world.branch_b1).name).not_to eq("Sucursal Centro Norte") }
      end

      response "404", "una sucursal de otra organización" do
        let!(:signed_in) { sign_in(user_with_role("company_manager", world, company: world.company_a)) }
        let(:other) { build_access_world }
        let(:id) { other.branch_a1.id }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { expect(with_tenant(other.organization) { Tenancy::Directory.branches.find(other.branch_a1.id).name }).not_to eq("Sucursal Centro Norte") }
      end

      response "422", "un teléfono que no es E.164: error en phone_e164 y nada cambia" do
        let!(:signed_in) { sign_in(user_with_role("company_manager", world, company: world.company_a)) }
        let(:body) { super().merge(phone_e164: "2270 1234") }
        schema "$ref" => "#/components/schemas/ValidationProblem"

        run_test! do |response|
          expect(response.parsed_body["code"]).to eq("tenancy.invalid")
          expect(response.parsed_body["errors"]).to include(a_hash_including("field" => "phone_e164"))
          expect(stored.name).to eq(world.branch_a1.name)
        end
      end

      response "422", "un nombre vacío: error en name" do
        let!(:signed_in) { sign_in(user_with_role("company_manager", world, company: world.company_a)) }
        let(:body) { { name: "  " } }
        schema "$ref" => "#/components/schemas/ValidationProblem"

        run_test! { |response| expect(response.parsed_body["errors"]).to include(a_hash_including("field" => "name")) }
      end

      response "422", "la zona horaria no se cambia: error en time_zone y nada cambia" do
        let!(:signed_in) { sign_in(user_with_role("company_manager", world, company: world.company_a)) }
        let(:body) { super().merge(time_zone: "America/Guatemala") }
        schema "$ref" => "#/components/schemas/ValidationProblem"

        run_test! do |response|
          expect(response.parsed_body["code"]).to eq("tenancy.invalid")
          expect(response.parsed_body["errors"]).to include(a_hash_including("field" => "time_zone"))
          expect(stored).to have_attributes(time_zone: world.branch_a1.time_zone, name: world.branch_a1.name)
        end
      end

      response "422", "una clave que el contrato no declara: error en esa clave y nada cambia" do
        let!(:signed_in) { sign_in(user_with_role("company_manager", world, company: world.company_a)) }
        let(:body) { super().merge(slug: "centro-norte") }
        schema "$ref" => "#/components/schemas/ValidationProblem"

        run_test! do |response|
          expect(response.parsed_body["code"]).to eq("tenancy.invalid")
          expect(response.parsed_body["errors"]).to contain_exactly(a_hash_including("field" => "slug"))
          expect(stored).to have_attributes(name: world.branch_a1.name, phone_e164: world.branch_a1.phone_e164)
        end
      end
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
