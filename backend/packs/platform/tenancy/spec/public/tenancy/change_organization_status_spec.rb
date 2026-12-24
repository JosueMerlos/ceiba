require "rails_helper"

RSpec.describe Tenancy::ChangeOrganizationStatus do
  let(:organization) { create(:organization) }
  let(:operator) { Access::Principal::PlatformStaff.new(id: SecureRandom.uuid_v7, email: "op@ceiba.test", full_name: "Operadora") }

  before { Current.principal = operator }

  def events
    with_tenant(organization) do
      ApplicationRecord.connection.select_all("SELECT action, actor_type, actor_id, metadata FROM audit_events WHERE action LIKE 'organization.%' ORDER BY created_at, id").to_a
    end
  end

  def status = Tenancy::Directory.organization!(organization.id).status

  describe ".suspend" do
    it "suspende y audita con el operador y el motivo", :aggregate_failures do
      result = described_class.suspend(organization_id: organization.id, reason: "  Terminó el piloto  ")

      expect(result.changed).to be(true)
      expect(status).to eq("suspended")
      event = events.sole
      expect(event.values_at("action", "actor_type", "actor_id")).to eq([ "organization.suspended", "platform_staff", operator.id ])
      expect(JSON.parse(event["metadata"])).to include("reason" => "Terminó el piloto")
    end

    [ nil, "", "   ", "x" * 501 ].each do |reason|
      it "rechaza el motivo #{reason.inspect.truncate(12)} sin cambiar nada" do
        expect { described_class.suspend(organization_id: organization.id, reason:) }.to raise_error(Tenancy::SuspensionInvalid)

        expect(status).to eq("active")
        expect(events).to be_empty
      end
    end

    it "repetirla no cambia nada ni vuelve a auditar" do
      described_class.suspend(organization_id: organization.id, reason: "uno")

      result = described_class.suspend(organization_id: organization.id, reason: "dos")

      expect(result.changed).to be(false)
      expect(events.size).to eq(1)
    end

    it "si la auditoría falla, la organización sigue activa" do
      allow(Audit).to receive(:record).and_raise(ActiveRecord::StatementInvalid, "audit down")

      expect { described_class.suspend(organization_id: organization.id, reason: "uno") }.to raise_error(ActiveRecord::StatementInvalid)

      expect(status).to eq("active")
    end

    it "una organización inexistente es un no encontrado" do
      expect { described_class.suspend(organization_id: SecureRandom.uuid_v7, reason: "uno") }.to raise_error(ActiveRecord::RecordNotFound)
    end
  end

  describe ".reactivate" do
    it "reactiva y audita" do
      described_class.suspend(organization_id: organization.id, reason: "uno")

      result = described_class.reactivate(organization_id: organization.id)

      expect(result.changed).to be(true)
      expect(status).to eq("active")
      expect(events.map { it["action"] }).to eq(%w[organization.suspended organization.reactivated])
    end

    it "sobre una activa no hace nada" do
      expect(described_class.reactivate(organization_id: organization.id).changed).to be(false)
      expect(events).to be_empty
    end
  end
end
