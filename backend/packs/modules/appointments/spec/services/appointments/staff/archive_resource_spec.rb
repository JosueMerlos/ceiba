require "rails_helper"

RSpec.describe Appointments::Staff::ArchiveResource do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:) }

  def events(action) = Audit::Event.where(action:).to_a

  it "archiva (no borra) y audita", :aggregate_failures do
    with_tenant(organization) do
      resource = create(:resource, branch:)

      freeze_time do
        described_class.call(resource:)

        expect(resource.reload.archived_at).to eq(Time.current)
      end
      expect(Appointments::Resource.where(id: resource.id)).to exist
      expect(events("resource.archived").sole.after).to include("archived_at" => be_present)
    end
  end

  it "es idempotente: archivar uno archivado no cambia la fecha ni audita otra vez", :aggregate_failures do
    with_tenant(organization) do
      resource = create(:resource, branch:)
      described_class.call(resource:)
      first = resource.reload.archived_at

      travel(1.hour) { described_class.call(resource:) }

      expect(resource.reload.archived_at).to eq(first)
      expect(events("resource.archived").size).to eq(1)
    end
  end

  it "conserva su horario y sus ausencias (la historia sigue apuntando a ellos)", :aggregate_failures do
    with_tenant(organization) do
      resource = create(:resource, branch:)
      create(:weekly_schedule, branch:, resource:)
      create(:time_off, resource:)

      described_class.call(resource:)

      expect(Appointments::WeeklySchedule.where(resource_id: resource.id).count).to eq(1)
      expect(Appointments::TimeOff.where(resource_id: resource.id).count).to eq(1)
    end
  end

  describe "con citas por delante" do
    let(:now) { Time.utc(2026, 11, 10, 15) }
    let(:professional) { create_in(organization, :professional, company:) }

    around { |example| travel_to(now) { example.run } }

    def appointment_on(resource, starts_at:, status: "scheduled", ends_at: starts_at + 30.minutes)
      create(:appointment, professional:, branch:, resource:, starts_at:, ends_at:, status:)
    end

    def refusal(resource)
      described_class.call(resource:)
      nil
    rescue Appointments::HasUpcomingAppointments => error
      error
    end

    it "una cita agendada para mañana en el recurso: no archiva, no audita y dice cuántas, cuándo y dónde es la próxima", :aggregate_failures do
      with_tenant(organization) do
        resource = create(:resource, branch:)
        appointment_on(resource, starts_at: now + 2.days)
        appointment_on(resource, starts_at: now + 1.day, status: "confirmed")

        error = refusal(resource)

        expect(error).to have_attributes(upcoming_count: 2, next_starts_at: now + 1.day, next_branch_id: branch.id)
        expect(resource.reload.archived_at).to be_nil
        expect(events("resource.archived")).to be_empty
      end
    end

    it "sin citas por delante (pasadas, terminadas hace un minuto o canceladas): archiva", :aggregate_failures do
      with_tenant(organization) do
        resource = create(:resource, branch:)
        appointment_on(resource, starts_at: now - 1.day)
        appointment_on(resource, starts_at: now - 31.minutes, ends_at: now - 1.minute)
        appointment_on(resource, starts_at: now + 1.day, status: "cancelled")

        described_class.call(resource:)

        expect(resource.reload.archived_at).to eq(now)
        expect(events("resource.archived").size).to eq(1)
      end
    end

    it "la cita que empieza justo ahora todavía no terminó: no archiva", :aggregate_failures do
      with_tenant(organization) do
        resource = create(:resource, branch:)
        appointment_on(resource, starts_at: now)

        expect(refusal(resource)).to have_attributes(upcoming_count: 1, next_starts_at: now, next_branch_id: branch.id)
        expect(resource.reload.archived_at).to be_nil
      end
    end

    it "una cita agendada que empezó hace 15 minutos y termina en 45, sin check-in: no archiva", :aggregate_failures do
      with_tenant(organization) do
        resource = create(:resource, branch:)
        appointment_on(resource, starts_at: now - 15.minutes, ends_at: now + 45.minutes)

        expect(refusal(resource)).to have_attributes(upcoming_count: 1, next_starts_at: now - 15.minutes)
        expect(resource.reload.archived_at).to be_nil
      end
    end

    it "una cita en curso con check-in ya no está por ocurrir: archiva" do
      with_tenant(organization) do
        resource = create(:resource, branch:)
        appointment_on(resource, starts_at: now - 15.minutes, ends_at: now + 45.minutes, status: "checked_in")

        described_class.call(resource:)

        expect(resource.reload.archived_at).to eq(now)
      end
    end

    it "las citas de otro recurso no cuentan" do
      with_tenant(organization) do
        resource = create(:resource, branch:)
        appointment_on(create(:resource, branch:), starts_at: now + 1.day)

        described_class.call(resource:)

        expect(resource.reload.archived_at).to eq(now)
      end
    end
  end
end
