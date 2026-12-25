require "swagger_helper"

# The business overview. Behaviour is covered by the request and service specs; this pins the published contract.
# rswag requires the `let` to be named like the header parameter (`X-CSRF-Token`).
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
RSpec.describe "API v1: resumen de citas" do
  let(:world) { build_access_world }
  let(:organization_id) { world.organization.id }
  let(:company_id) { world.company_a.id }
  let(:branch_id) { world.branch_a1.id }
  let("X-CSRF-Token") { signed_in.csrf_token }
  let!(:signed_in) { sign_in(user_with_role("org_admin", world)) }
  let!(:modules_enabled) { with_tenant(world.organization) { Modules::Enable.call(company: world.company_a, key: "appointments") } }

  summary_schema = {
    type: :object, required: %w[data], additionalProperties: false,
    properties: { data: { "$ref" => "#/components/schemas/AppointmentsSummary" } }
  }

  description = "Exige `appointments.appointment.count`. Cifras, serie, rankings y, con una sola sucursal, el día de hoy. " \
                "`period` es `month` (por defecto), `quarter` o `year`; `date` es cualquier día del periodo (por defecto hoy en la zona de la empresa). " \
                "Un valor inválido o repetido, un periodo futuro o anterior a 2000 responden 400 `request.bad_request`. " \
                "Las citas sin cerrar cuentan como reservas pero no como atendidas, así que un periodo en curso puede salir bajo. " \
                "Límite: 30 por minuto y persona (429 `rate_limit.exceeded`)."

  [ [ "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/summary", "Resumen de la empresa: las sucursales donde se puede contar", false ],
    [ "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/summary", "Resumen de una sucursal", true ] ].each do |route, title, in_branch|
    path route do
      parameter name: :organization_id, in: :path, schema: { type: :string, format: :uuid }, required: true
      parameter name: :company_id, in: :path, schema: { type: :string, format: :uuid }, required: true
      parameter name: :branch_id, in: :path, schema: { type: :string, format: :uuid }, required: true if in_branch

      get title do
        tags "Resumen"
        description(description)
        produces "application/json", "application/problem+json"
        security [ { cookieAuth: [] } ]
        parameter name: :period, in: :query, schema: { type: :string, enum: %w[month quarter year] }, required: false
        parameter name: :date, in: :query, schema: { type: :string, format: :date }, required: false

        response "200", "el periodo pedido" do
          let(:period) { "quarter" }

          schema summary_schema

          run_test! { |response| expect(response.parsed_body.dig("data", "period", "unit")).to eq("quarter") }
        end

        response "400", "un periodo que no existe" do
          let(:period) { "week" }

          schema "$ref" => "#/components/schemas/Problem"

          run_test!
        end

        response "403", "sin permiso para contar citas" do
          let!(:signed_in) { sign_in(user_with_role("receptionist", world, branch: world.branch_a1)) }

          schema "$ref" => "#/components/schemas/Problem"

          run_test!
        end
      end
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
