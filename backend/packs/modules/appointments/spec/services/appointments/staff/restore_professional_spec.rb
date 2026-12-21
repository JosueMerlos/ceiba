require "rails_helper"

RSpec.describe Appointments::Staff::RestoreProfessional do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }

  def events(action) = Audit::Event.where(action:).to_a

  it "limpia archived_at, conserva el id y lo devuelve al listado de gestión", :aggregate_failures do
    with_tenant(organization) do
      professional = create(:professional, company:, archived_at: Time.zone.local(2026, 1, 1))

      described_class.call(professional:)

      expect(Appointments::Professional.find(professional.id).archived_at).to be_nil
      expect(Appointments::Professional.where(company_id: company.id).unarchived.pluck(:id)).to eq([ professional.id ])
    end
  end

  it "audita la restauración una vez, con el antes y el después", :aggregate_failures do
    with_tenant(organization) do
      professional = create(:professional, company:, archived_at: Time.zone.local(2026, 1, 1))

      described_class.call(professional:)

      event = events("professional.restored").sole
      expect(event).to have_attributes(auditable_type: "Appointments::Professional", auditable_id: professional.id)
      expect(event.before).to eq("archived_at" => "2026-01-01T00:00:00.000Z")
      expect(event.after.keys).to eq([ "archived_at" ])
    end
  end

  it "restaurar dos veces audita solo la primera" do
    with_tenant(organization) do
      professional = create(:professional, company:, archived_at: Time.zone.local(2026, 1, 1))

      2.times { described_class.call(professional:) }

      expect(events("professional.restored").size).to eq(1)
    end
  end

  it "restaurar uno vigente no audita nada" do
    with_tenant(organization) do
      professional = create(:professional, company:)

      described_class.call(professional:)

      expect(events("professional.restored")).to be_empty
    end
  end

  it "decide con la fila bloqueada: un restore sobre una copia desactualizada no repite la auditoría de otro restore" do
    with_tenant(organization) do
      professional = create(:professional, company:, archived_at: Time.zone.local(2026, 1, 1))
      stale = Appointments::Professional.find(professional.id)
      described_class.call(professional:)

      described_class.call(professional: stale)

      expect(events("professional.restored").size).to eq(1)
    end
  end

  it "si su persona ya está en otro profesional vigente de la empresa, no se restaura ni audita", :aggregate_failures do
    user = create(:user)
    user_with_role("receptionist", organization, branch: create_in(organization, :branch, company:), user:)

    with_tenant(organization) do
      professional = create(:professional, company:, user_id: user.id, archived_at: Time.zone.local(2026, 1, 1))
      create(:professional, company:, user_id: user.id)

      expect { described_class.call(professional:) }.to raise_error(ActiveRecord::RecordInvalid) { |error|
        expect(error.record.errors.details[:user_id]).to include(a_hash_including(error: :taken))
      }
      expect(Appointments::Professional.find(professional.id).archived_at).to eq(Time.zone.local(2026, 1, 1))
      expect(events("professional.restored")).to be_empty
    end
  end

  it "uno archivado estando pausado vuelve pausado, y uno activo vuelve activo", :aggregate_failures do
    with_tenant(organization) do
      paused = create(:professional, company:, active: false, archived_at: Time.zone.local(2026, 1, 1))
      active = create(:professional, company:, archived_at: Time.zone.local(2026, 1, 1))

      described_class.call(professional: paused)
      described_class.call(professional: active)

      expect(Appointments::Professional.find(paused.id)).to have_attributes(active: false, archived_at: nil)
      expect(Appointments::Professional.find(active.id)).to have_attributes(active: true, archived_at: nil)
    end
  end
end
