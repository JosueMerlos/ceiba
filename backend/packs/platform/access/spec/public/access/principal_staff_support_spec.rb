require "rails_helper"

RSpec.describe Access::Principal::StaffSupport do
  let(:organization) { create(:organization) }
  let(:principal) { described_class.new(id: SecureRandom.uuid_v7, email: "op@ceiba.test", full_name: "Operadora", organization_id: organization.id, grant_id: SecureRandom.uuid_v7) }

  def activated = with_tenant(organization) { principal.activate!(organization.id) }

  it "responde todo lo que Principal::User responde: un método nuevo en User sin su par lo rompe" do
    expect(Access::Principal::User.public_instance_methods - described_class.public_instance_methods).to eq([])
  end

  it "es personal de plataforma a efectos de auditoría y enmascara los datos personales" do
    expect([ principal.kind, principal.actor_type, principal.masks_pii? ]).to eq([ :staff_support, "platform_staff", true ])
    expect(Access::Principal::User.new(Identity::Principal::User.new(id: "1", email: "a@b.c", full_name: "A")).masks_pii?).to be(false)
  end

  it "tiene exactamente los permisos registrados *.read, sin read_own ni escritura" do
    company = create_in(organization, :company)
    with_tenant(organization) { Modules::Enable.call(company:, key: "appointments") }

    keys = with_tenant(organization) { principal.activate!(organization.id).permission_keys_in(company_id: company.id) }

    expected = Access.permission_keys.select { it.split(".").last == "read" && !it.start_with?("sample") }.sort
    expect(keys).to eq(expected)
  end

  it "un módulo inactivo no aporta permisos" do
    company = create_in(organization, :company)

    keys = with_tenant(organization) { principal.activate!(organization.id).permission_keys_in(company_id: company.id) }

    expect(keys.grep(/\Aappointments\./)).to eq([])
  end

  it "no puede nada en otra organización ni se activa en ella", :aggregate_failures do
    other = create(:organization)

    expect(activated.can?("platform.organization.read", Access::Scope.organization(other.id))).to be(false)
    expect { with_tenant(other) { principal.activate!(other.id) } }.to raise_error(ArgumentError)
    expect { Access.with_context(principal:, organization_id: other.id) { nil } }.to raise_error(ActiveRecord::RecordNotFound)
  end

  # No transactional fixtures: the context only sets READ ONLY on a real outermost transaction.
  describe "contexto de solo lectura" do
    self.use_transactional_tests = false

    let!(:organization) { Tenancy::Organization.create!(name: "Soporte") }
    let(:principal) { described_class.new(id: SecureRandom.uuid_v7, email: "op@ceiba.test", full_name: "Operadora", organization_id: organization.id, grant_id: SecureRandom.uuid_v7) }

    after { Tenancy::Organization.where(id: organization.id).delete_all }

    it "Access.with_context abre en solo lectura sin pedirlo: PostgreSQL rechaza la escritura" do
      mode = Access.with_context(principal:, organization_id: organization.id) do
        ApplicationRecord.connection.select_value("SHOW transaction_read_only")
      end

      expect(mode).to eq("on")
    end
  end
end
