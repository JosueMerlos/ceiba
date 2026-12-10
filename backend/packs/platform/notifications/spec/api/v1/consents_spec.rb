require "swagger_helper"

# Consents of a customer, read and recorded from the branch the staff acts from. Reading asks for platform.customer.read and
# recording or withdrawing for platform.customer.update, at the branch's scope; the customer must be of the route's company.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
RSpec.describe "API v1: consentimientos del cliente" do
  let(:world) { build_access_world }
  let(:organization_id) { world.organization.id }
  let(:company_id) { world.company_a.id }
  let(:branch_id) { world.branch_a1.id }
  let(:receptionist) { user_with_role("receptionist", world, branch: world.branch_a1) }
  let(:customer) { create_in(world.organization, :customer, company: world.company_a, email: "ana@example.com") }
  let(:customer_id) { customer.id }
  let("X-CSRF-Token") { signed_in.csrf_token }

  list_schema = { type: :object, required: %w[data], additionalProperties: false, properties: { data: { type: :array, items: { "$ref" => "#/components/schemas/Consent" } } } }
  single_schema = { type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/Consent" } } }

  path "/api/v1/organizations/{organization_id}/companies/{company_id}/branches/{branch_id}/customers/{customer_id}/consents" do
    parameter name: :organization_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :company_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :branch_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :customer_id, in: :path, schema: { type: :string, format: :uuid }, required: true

    get "Historial de consentimientos del cliente" do
      tags "Clientes"
      description "Exige `platform.customer.read` en la sucursal. Del más nuevo al más antiguo; los vigentes tienen `revoked_at` null."
      produces "application/json", "application/problem+json"
      security [ { cookieAuth: [] } ]

      response "200", "el historial" do
        let!(:signed_in) { sign_in(receptionist) }
        let!(:consent) { create_in(world.organization, :customer_consent, customer:) }
        schema list_schema

        run_test! { |response| expect(response.parsed_body["data"].pluck("id")).to eq([ consent.id ]) }
      end

      response "403", "sin `platform.customer.read`" do
        let!(:signed_in) { sign_in(user_with_role("professional", world, branch: world.branch_a1)) }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("access.forbidden") }
      end

      response "404", "un cliente de otra empresa" do
        let!(:signed_in) { sign_in(receptionist) }
        let(:customer_id) { create_in(world.organization, :customer, company: world.company_b).id }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("resource.not_found") }
      end
    end

    post "Registra que el cliente aceptó recibir recordatorios por un canal" do
      tags "Clientes"
      description "Exige `platform.customer.update` en la sucursal. Queda con `source = staff_entry` y el usuario como evidencia. " \
                  "Si ya está vigente responde 200 con el mismo registro. El canal `email` exige que el cliente tenga correo."
      consumes "application/json"
      produces "application/json", "application/problem+json"
      security [ { cookieAuth: [] } ]
      parameter name: "X-CSRF-Token", in: :header, schema: { type: :string }, required: true
      parameter name: :body, in: :body, required: true, schema: { "$ref" => "#/components/schemas/ConsentInput" }
      let(:body) { { purpose: "appointment_reminders", channel: "whatsapp" } }

      response "201", "registrado" do
        let!(:signed_in) { sign_in(receptionist) }
        schema single_schema

        run_test! { |response| expect(response.parsed_body["data"]).to include("channel" => "whatsapp", "source" => "staff_entry", "revoked_at" => nil) }
      end

      response "200", "ya estaba vigente" do
        let!(:signed_in) { sign_in(receptionist) }
        let!(:consent) { create_in(world.organization, :customer_consent, customer:) }
        schema single_schema

        run_test! { |response| expect(response.parsed_body["data"]["id"]).to eq(consent.id) }
      end

      response "403", "sin `platform.customer.update`" do
        let!(:signed_in) { sign_in(user_with_custom_role(world, scope_level: "branch", branch: world.branch_a1, permissions: %w[platform.customer.read])) }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("access.forbidden") }
      end

      response "422", "un cliente archivado" do
        let!(:signed_in) { sign_in(receptionist) }
        before { with_tenant(world.organization) { Customers::Archive.call(customer:) } }

        schema "$ref" => "#/components/schemas/ValidationProblem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("validation.failed") }
      end

      response "422", "un canal desconocido" do
        let!(:signed_in) { sign_in(receptionist) }
        let(:body) { { purpose: "appointment_reminders", channel: "sms" } }
        schema "$ref" => "#/components/schemas/ValidationProblem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("validation.failed") }
      end
    end
  end

  path "/api/v1/organizations/{organization_id}/companies/{company_id}/branches/{branch_id}/customers/{customer_id}/consents/{id}" do
    parameter name: :organization_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :company_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :branch_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :customer_id, in: :path, schema: { type: :string, format: :uuid }, required: true
    parameter name: :id, in: :path, schema: { type: :string, format: :uuid }, required: true

    delete "Retira un consentimiento vigente" do
      tags "Clientes"
      description "Exige `platform.customer.update` en la sucursal. Queda revocado con `revoke_source = staff_entry`; uno ya revocado no cambia."
      produces "application/problem+json"
      security [ { cookieAuth: [] } ]
      parameter name: "X-CSRF-Token", in: :header, schema: { type: :string }, required: true
      let(:consent) { create_in(world.organization, :customer_consent, customer:) }
      let(:id) { consent.id }

      response "204", "retirado" do
        let!(:signed_in) { sign_in(receptionist) }

        run_test! { expect(with_tenant(world.organization) { consent.reload.revoked_at }).to be_present }
      end

      response "404", "un consentimiento de otra empresa" do
        let!(:signed_in) { sign_in(receptionist) }
        let(:id) { create_in(world.organization, :customer_consent, customer: create_in(world.organization, :customer, company: world.company_b)).id }
        schema "$ref" => "#/components/schemas/Problem"

        run_test! { |response| expect(response.parsed_body["code"]).to eq("resource.not_found") }
      end
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers
