require "swagger_helper"

# A customer's figures at the branch the staff acts from, for the customer profile: how many appointments, how many were
# attended, how many were missed and when the last attended one was. Same policy and same branch filter as the history.
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe "API v1: cifras de citas de un cliente" do
  let(:world) { build_access_world }
  let(:organization_id) { world.organization.id }
  let(:company_id) { world.company_a.id }
  let(:branch_id) { world.branch_a1.id }
  let!(:signed_in) { sign_in(user_with_role("receptionist", world, branch: world.branch_a1)) }
  let!(:modules_enabled) { with_tenant(world.organization) { Modules::Enable.call(company: world.company_a, key: "appointments") } }
  let(:customer) { create_in(world.organization, :customer, company: world.company_a) }
  let(:customer_id) { customer.id }
  let(:service) { create_in(world.organization, :service, company: world.company_a, name: "Corte") }
  let(:professional) { create_in(world.organization, :professional, company: world.company_a, display_name: "Marta") }

  def visit(starts_at, status, branch: world.branch_a1, who: customer)
    with_tenant(world.organization) do
      columns = status == "cancelled" ? { cancelled_by: "customer", cancellation_reason: "customer_request" } : {}
      create(:appointment, professional:, branch:, customer: who, starts_at:, status:, **columns)
    end
  end

  path "/api/v1/organizations/{organization_id}/companies/{company_id}/appointments/branches/{branch_id}/customers/{customer_id}/appointment_stats" do
    parameter name: :organization_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :company_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :branch_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :customer_id, in: :path, schema: { type: :string, format: :uuid }, required: true

    get "Cifras de las citas de un cliente en la sucursal" do
      tags "Citas"
      description "Cuenta las citas del cliente EN LA SUCURSAL de la ruta: `total` (todas menos las reprogramadas), `attended` " \
                  "(`completed` + `checked_in`), `no_show`, `last_visit_at` (la más reciente de las asistidas, o `null`), `upcoming` " \
                  "(programadas o confirmadas posteriores a este instante) y `past` (el resto sin las reprogramadas; `upcoming + past = total`). Exige " \
                  "`appointments.appointment.read` en la sucursal, igual que el historial. Un cliente archivado conserva sus cifras; uno restaurado solo " \
                  "cuenta las citas creadas desde su restauración."
      produces "application/json", "application/problem+json"
      security [ { cookieAuth: [] } ]

      stats_schema = { type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/CustomerAppointmentStats" } } }

      response "200", "las cifras del cliente en la sucursal" do
        schema stats_schema
        let!(:visits) do
          {
            completed_old: visit(Time.utc(2026, 11, 2, 15), "completed"),
            completed_new: visit(Time.utc(2026, 11, 20, 15), "completed"),
            checked_in: visit(Time.utc(2026, 11, 18, 15), "checked_in"),
            no_show: visit(Time.utc(2026, 11, 9, 15), "no_show"),
            cancelled: visit(Time.utc(2026, 11, 5, 15), "cancelled"),
            future: visit(Time.current + 2.days, "scheduled"),
            rescheduled: visit(Time.utc(2026, 11, 10, 15), "rescheduled")
          }
        end

        run_test! do |response|
          expect(response.parsed_body["data"]).to eq(
            "total" => 6, "attended" => 3, "no_show" => 1,
            "last_visit_at" => visits[:completed_new].starts_at.iso8601(3),
            "upcoming" => 1, "past" => 5
          )
        end
      end

      response "200", "un cliente sin citas responde ceros y ninguna última visita" do
        schema stats_schema
        let!(:other_customer_visit) { visit(Time.utc(2026, 11, 2, 15), "completed", who: create_in(world.organization, :customer, company: world.company_a)) }

        run_test! do |zero|
          expect(zero.parsed_body["data"]).to eq("total" => 0, "attended" => 0, "no_show" => 0, "last_visit_at" => nil, "upcoming" => 0, "past" => 0)

          # The zero is the filter, not an empty table: the other customer's own figures do count their visit.
          get "/api/v1/organizations/#{organization_id}/companies/#{company_id}/appointments/branches/#{branch_id}/customers/" \
              "#{other_customer_visit.customer_id}/appointment_stats", headers: signed_in.csrf_headers
          expect(response.parsed_body.dig("data", "total")).to eq(1)
        end
      end

      response "200", "un cliente archivado conserva sus cifras" do
        schema stats_schema
        let!(:archived_visit) { visit(Time.utc(2026, 11, 2, 15), "completed") }
        let!(:archived) { with_tenant(world.organization) { Customers::Archive.call(customer:) } }

        run_test! do |response|
          expect(response.parsed_body.dig("data", "attended")).to eq(1)
          expect(response.parsed_body.dig("data", "last_visit_at")).to eq(archived_visit.starts_at.iso8601(3))
        end
      end

      response "200", "un cliente restaurado solo cuenta las citas creadas desde su restauración" do
        schema stats_schema
        # The previous holder of the number booked these two, one of them still ahead; the new holder booked the last one.
        let!(:before_restore) do
          [ visit(Time.utc(2026, 11, 2, 15), "completed"), visit(Time.current + 3.days, "scheduled") ]
            .each { |visited| with_tenant(world.organization) { visited.update_columns(created_at: Time.utc(2026, 11, 1, 12)) } }
        end
        let!(:restored) { with_tenant(world.organization) { customer.update_columns(restored_at: Time.utc(2026, 11, 25, 12)) } }
        let!(:after_restore) { visit(Time.current + 5.days, "scheduled") }

        run_test! do |response|
          expect(response.parsed_body["data"]).to eq("total" => 1, "attended" => 0, "no_show" => 0, "last_visit_at" => nil, "upcoming" => 1, "past" => 0)
        end
      end

      response "403", "un profesional, que solo ve sus propias citas, no lee las cifras del cliente" do
        schema "$ref" => "#/components/schemas/Problem"
        let!(:signed_in) { sign_in(user_with_role("professional", world, branch: world.branch_a1)) }

        run_test!
      end

      response "404", "un cliente de otra empresa no existe para esta ruta" do
        schema "$ref" => "#/components/schemas/Problem"
        let(:customer_id) { create_in(world.organization, :customer, company: world.company_b).id }

        run_test!
      end

      response "404", "con el módulo de citas desactivado en la empresa (el gate)" do
        schema "$ref" => "#/components/schemas/Problem"
        let!(:module_disabled) { with_tenant(world.organization) { Modules::Disable.call(company: world.company_a, key: "appointments") } }

        run_test!
      end
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
