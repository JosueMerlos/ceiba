require "rails_helper"

RSpec.describe Appointments::Staff::RestoreResource do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:) }

  def events(action) = Audit::Event.where(action:).to_a

  it "limpia archived_at, conserva el id y lo devuelve al listado de gestión", :aggregate_failures do
    with_tenant(organization) do
      resource = create(:resource, branch:, archived_at: Time.zone.local(2026, 1, 1))

      described_class.call(resource:)

      expect(Appointments::Resource.find(resource.id).archived_at).to be_nil
      expect(Appointments::Resource.where(branch_id: branch.id).unarchived.pluck(:id)).to eq([ resource.id ])
    end
  end

  it "audita la restauración una vez, con el antes, el después y la sucursal", :aggregate_failures do
    with_tenant(organization) do
      resource = create(:resource, branch:, archived_at: Time.zone.local(2026, 1, 1))

      described_class.call(resource:)

      event = events("resource.restored").sole
      expect(event).to have_attributes(auditable_type: "Appointments::Resource", auditable_id: resource.id)
      expect(event.before).to eq("archived_at" => "2026-01-01T00:00:00.000Z")
      expect(event.after.keys).to eq([ "archived_at" ])
      expect(event.metadata).to include("branch_id" => branch.id)
    end
  end

  it "restaurar dos veces audita solo la primera" do
    with_tenant(organization) do
      resource = create(:resource, branch:, archived_at: Time.zone.local(2026, 1, 1))

      2.times { described_class.call(resource:) }

      expect(events("resource.restored").size).to eq(1)
    end
  end

  it "decide con la fila bloqueada: un restore sobre una copia desactualizada no repite la auditoría de otro restore" do
    with_tenant(organization) do
      resource = create(:resource, branch:, archived_at: Time.zone.local(2026, 1, 1))
      stale = Appointments::Resource.find(resource.id)
      described_class.call(resource:)

      described_class.call(resource: stale)

      expect(events("resource.restored").size).to eq(1)
    end
  end

  it "uno archivado estando pausado vuelve pausado" do
    with_tenant(organization) do
      resource = create(:resource, branch:, active: false, archived_at: Time.zone.local(2026, 1, 1))

      described_class.call(resource:)

      expect(Appointments::Resource.find(resource.id)).to have_attributes(active: false, archived_at: nil)
    end
  end
end
