require "swagger_helper"

# Overrides of a company's services seen from the COMPANY instead of a branch, for the "varies in N branches" label.
# Each principal gets only the overrides of the branches where it can already read the catalog: the result is the union
# of the branch endpoints, so access is never widened.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
RSpec.describe "API v1: overrides de servicio de toda la empresa" do
  let(:world) { build_access_world }
  let(:organization_id) { world.organization.id }
  let(:company_id) { world.company_a.id }
  let(:manager) { user_with_role("company_manager", world, company: world.company_a) }
  let("X-CSRF-Token") { signed_in.csrf_token }
  let!(:modules_enabled) do
    with_tenant(world.organization) { [ world.company_a, world.company_b ].each { |company| Modules::Enable.call(company:, key: "appointments") } }
  end
  let!(:service) { create_in(world.organization, :service, company: world.company_a, price_minor: 20_000, duration_minutes: 30) }
  let!(:other_service) { create_in(world.organization, :service, company: world.company_a, name: "Barba") }
  let!(:mine) { override_in(service, world.branch_a1, duration_minutes: 45, price_minor: 25_000) }
  let!(:sibling) { override_in(service, world.branch_a2, price_minor: 30_000) }

  def override_in(service, branch, **attributes) = create_in(world.organization, :branch_service_override, service:, branch:, **attributes)

  list_schema = {
    type: :object, required: %w[data page], additionalProperties: false, properties: {
      data: { type: :array, items: { "$ref" => "#/components/schemas/ServiceOverride" } },
      page: { "$ref" => "#/components/schemas/PageInfo" }
    }
  }

  path "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/service_overrides" do
    parameter name: :organization_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :company_id, in: :path, schema: { type: :string, format: :uuid }, required: true

    get "Lista los overrides de servicio de toda la empresa" do
      tags "Servicios"
      description "Devuelve los overrides de las sucursales donde el principal ya tiene `appointments.service.read` a alcance de " \
                  "sucursal: la unión exacta de los endpoints por sucursal, sin ampliar el acceso. No incluye servicios archivados. " \
                  "Paginado por cursor."
      produces "application/json", "application/problem+json"
      security [ { cookieAuth: [] } ]
      parameter name: :limit, in: :query, schema: { type: :integer, minimum: 1, maximum: 100 }, required: false
      parameter name: :after, in: :query, schema: { type: :string }, required: false

      response "200", "el company_manager ve los overrides de todas las sucursales de su empresa" do
        let!(:signed_in) { sign_in(manager) }
        let!(:other_company_override) { override_in(create_in(world.organization, :service, company: world.company_b), world.branch_b1, duration_minutes: 10) }
        schema list_schema

        run_test! do |response|
          expect(response.parsed_body["data"].pluck("id")).to contain_exactly(mine.id, sibling.id)
          expect(response.parsed_body["data"].map { it.values_at("branch_id", "service_id", "price_minor") })
            .to contain_exactly([ mine.branch_id, service.id, 25_000 ], [ sibling.branch_id, service.id, 30_000 ])
        end
      end

      response "200", "un receptionist de una sucursal solo ve los de su sucursal" do
        let!(:signed_in) { sign_in(user_with_role("receptionist", world, branch: world.branch_a1)) }
        schema list_schema

        run_test! { |response| expect(response.parsed_body["data"].pluck("id")).to eq([ mine.id ]) }
      end

      response "200", "un branch_manager solo ve los de su sucursal" do
        let!(:signed_in) { sign_in(user_with_role("branch_manager", world, branch: world.branch_a2)) }
        schema list_schema

        run_test! { |response| expect(response.parsed_body["data"].pluck("id")).to eq([ sibling.id ]) }
      end

      response "200", "excluye los overrides de servicios archivados" do
        let!(:signed_in) { sign_in(manager) }
        let!(:archived_service) { create_in(world.organization, :service, company: world.company_a, name: "Viejo", archived_at: Time.current) }
        let!(:archived_override) { override_in(archived_service, world.branch_a1, duration_minutes: 10) }
        schema list_schema

        run_test! { |response| expect(response.parsed_body["data"].pluck("id")).to contain_exactly(mine.id, sibling.id) }
      end

      response "200", "paginado por cursor" do
        let!(:signed_in) { sign_in(manager) }
        let(:limit) { 1 }
        schema list_schema

        run_test! do |response|
          expect(response.parsed_body["data"].size).to eq(1)
          expect(response.parsed_body["page"]["has_more"]).to be(true)
        end
      end

      response "401", "sin sesión válida" do
        let!(:signed_in) { Struct.new(:csrf_token).new("sin-sesion") }
        schema "$ref" => "#/components/schemas/Problem"

        run_test!
      end

      response "403", "un rol de organización no tiene permiso de servicios" do
        let!(:signed_in) { sign_in(user_with_role("org_admin", world)) }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("access.forbidden") }
      end

      response "404", "el company_manager de la empresa hermana (misma organización) no ve la empresa de la ruta" do
        let!(:signed_in) { sign_in(user_with_role("company_manager", world, company: world.company_b)) }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("resource.not_found") }
      end

      response "404", "una empresa de otra organización" do
        let!(:signed_in) { sign_in(manager) }
        let(:company_id) { build_access_world.company_a.id }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("resource.not_found") }
      end

      response "404", "con el módulo de citas desactivado en la empresa (el gate)" do
        let!(:signed_in) { sign_in(manager) }
        let!(:module_disabled) { with_tenant(world.organization) { Modules::Disable.call(company: world.company_a, key: "appointments") } }
        schema "$ref" => "#/components/schemas/Problem"

        run_test!
      end
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
