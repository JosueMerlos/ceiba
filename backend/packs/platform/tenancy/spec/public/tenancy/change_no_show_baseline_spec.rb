require "rails_helper"

RSpec.describe Tenancy::ChangeNoShowBaseline do
  let(:organization) { create(:organization) }
  let(:operator) { Access::Principal::PlatformStaff.new(id: SecureRandom.uuid_v7, email: "op@ceiba.test", full_name: "Operadora") }

  before { Current.principal = operator }

  def events(of = organization)
    with_tenant(of) do
      Audit::Event.where(action: "organization.no_show_baseline_changed").order(:created_at, :id).to_a
    end
  end

  def stored(of = organization) = Tenancy::Directory.organization!(of.id).baseline_no_show_percent

  def change(percent, of: organization) = described_class.call(organization_id: of.id, percent:)

  it "guarda el dato y audita el antes y el después a nombre del operador", :aggregate_failures do
    result = change(18)

    expect(result.changed).to be(true)
    expect(stored).to eq(18)
    expect(events.sole).to have_attributes(
      actor_type: "platform_staff", actor_id: operator.id,
      before: { "baseline_no_show_percent" => nil }, after: { "baseline_no_show_percent" => 18 }
    )
  end

  [ 0, 100 ].each do |percent|
    it "acepta #{percent}" do
      change(percent)

      expect(stored).to eq(percent)
    end
  end

  [ -1, 101 ].each do |percent|
    it "rechaza #{percent} sin escribir nada" do
      expect { change(percent) }.to raise_error(Tenancy::NoShowBaselineInvalid)

      expect(stored).to be_nil
      expect(events).to be_empty
    end
  end

  it "repetir el mismo valor no cambia nada ni vuelve a auditar" do
    change(18)

    expect(change(18).changed).to be(false)
    expect(events.size).to eq(1)
  end

  it "nil quita el dato y lo audita" do
    change(18)

    expect(change(nil).changed).to be(true)
    expect(stored).to be_nil
    expect(events.last).to have_attributes(before: { "baseline_no_show_percent" => 18 }, after: { "baseline_no_show_percent" => nil })
  end

  it "quitar un dato que no existe no registra nada" do
    expect(change(nil).changed).to be(false)
    expect(events).to be_empty
  end

  it "si la auditoría falla, el dato no cambia" do
    allow(Audit).to receive(:record).and_raise(ActiveRecord::StatementInvalid, "audit down")

    expect { change(18) }.to raise_error(ActiveRecord::StatementInvalid)

    expect(stored).to be_nil
  end

  it "cambiar una organización no toca otra ni deja eventos en ella" do
    other = create(:organization)
    change(18)

    expect(stored(other)).to be_nil
    expect(events(other)).to be_empty
  end

  it "una organización inexistente o suspendida es un no encontrado" do
    expect { described_class.call(organization_id: SecureRandom.uuid_v7, percent: 5) }.to raise_error(ActiveRecord::RecordNotFound)

    Tenancy::ChangeOrganizationStatus.suspend(organization_id: organization.id, reason: "Fin del piloto")

    expect { change(5) }.to raise_error(ActiveRecord::RecordNotFound)
  end

  it "la base de datos rechaza un valor fuera de rango" do
    expect { Tenancy::Organization.where(id: organization.id).update_all(baseline_no_show_percent: 101) }
      .to raise_error(ActiveRecord::StatementInvalid, /chk_organizations_baseline_no_show_percent/)
  end
end
