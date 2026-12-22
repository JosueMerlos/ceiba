require "rails_helper"

RSpec.describe Appointments::Staff::ArchiveProfessional do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }

  def events(action) = Audit::Event.where(action:).to_a

  it "archiva (no borra) y audita", :aggregate_failures do
    with_tenant(organization) do
      professional = create(:professional, company:)

      freeze_time do
        described_class.call(professional:)

        expect(professional.reload.archived_at).to eq(Time.current)
      end
      expect(Appointments::Professional.where(id: professional.id)).to exist
      expect(events("professional.archived").sole.after).to include("archived_at" => be_present)
    end
  end

  it "es idempotente: archivar uno archivado no cambia la fecha ni audita otra vez", :aggregate_failures do
    with_tenant(organization) do
      professional = create(:professional, company:)
      described_class.call(professional:)
      first = professional.reload.archived_at

      travel(1.hour) { described_class.call(professional:) }

      expect(professional.reload.archived_at).to eq(first)
      expect(events("professional.archived").size).to eq(1)
    end
  end

  it "conserva sus asignaciones y servicios (la historia sigue apuntando a ellos)", :aggregate_failures do
    with_tenant(organization) do
      professional = create(:professional, company:)
      create(:professional_branch_assignment, professional:)
      create(:professional_service, professional:)

      described_class.call(professional:)

      expect(Appointments::ProfessionalBranchAssignment.where(professional_id: professional.id).count).to eq(1)
      expect(Appointments::ProfessionalService.where(professional_id: professional.id).count).to eq(1)
    end
  end

  it "un deadlock con una reserva en curso se responde como ArchiveConflict, sin archivar ni auditar", :aggregate_failures do
    with_tenant(organization) do
      professional = create(:professional, company:)

      expect {
        Appointments::Staff.archive!(professional, appointments: Appointments::Appointment.none, action: "professional.archived") do
          raise ActiveRecord::Deadlocked, "deadlock detected"
        end
      }.to raise_error(Appointments::ArchiveConflict)
      expect(professional.reload.archived_at).to be_nil
      expect(events("professional.archived")).to be_empty
    end
  end

  it "un deadlock real de la base deja usable la transacción de la petición que lo envuelve", :aggregate_failures do
    with_tenant(organization) do
      professional = create(:professional, company:)

      expect {
        Appointments::Staff.archive!(professional, appointments: Appointments::Appointment.none, action: "professional.archived") do
          ApplicationRecord.connection.execute("DO $$ BEGIN RAISE EXCEPTION 'deadlock detected' USING ERRCODE = '40P01'; END $$")
        end
      }.to raise_error(Appointments::ArchiveConflict)
      expect(Appointments::Professional.where(id: professional.id, archived_at: nil)).to exist
    end
  end

  describe "con citas por delante" do
    let(:now) { Time.utc(2026, 11, 10, 15) }
    let(:branch) { create_in(organization, :branch, company:) }
    let(:other_branch) { create_in(organization, :branch, company:) }

    around { |example| travel_to(now) { example.run } }

    def appointment_of(professional, starts_at:, branch: self.branch, status: "scheduled", ends_at: starts_at + 30.minutes)
      create(:appointment, professional:, branch:, starts_at:, ends_at:, status:)
    end

    def refusal(professional)
      described_class.call(professional:)
      nil
    rescue Appointments::HasUpcomingAppointments => error
      error
    end

    it "una cita agendada para mañana: no archiva, no audita y dice cuántas, cuándo y dónde es la próxima", :aggregate_failures do
      with_tenant(organization) do
        professional = create(:professional, company:)
        appointment_of(professional, starts_at: now + 1.day)

        error = refusal(professional)

        expect(error).to have_attributes(upcoming_count: 1, next_starts_at: now + 1.day, next_branch_id: branch.id)
        expect(professional.reload.archived_at).to be_nil
        expect(events("professional.archived")).to be_empty
      end
    end

    it "4 citas en dos sucursales: las cuenta todas y la próxima es la más cercana, con su sucursal", :aggregate_failures do
      with_tenant(organization) do
        professional = create(:professional, company:)
        appointment_of(professional, starts_at: now + 3.days)
        appointment_of(professional, starts_at: now + 2.days, status: "confirmed")
        appointment_of(professional, starts_at: now + 4.days, branch: other_branch)
        appointment_of(professional, starts_at: now + 1.hour, branch: other_branch)

        error = refusal(professional)

        expect(error).to have_attributes(upcoming_count: 4, next_starts_at: now + 1.hour, next_branch_id: other_branch.id)
        expect(professional.reload.archived_at).to be_nil
      end
    end

    it "solo citas pasadas, canceladas, de no presentación o ya en curso: archiva", :aggregate_failures do
      with_tenant(organization) do
        professional = create(:professional, company:)
        appointment_of(professional, starts_at: now - 1.day)
        appointment_of(professional, starts_at: now + 1.day, status: "cancelled")
        appointment_of(professional, starts_at: now + 2.days, status: "no_show")
        appointment_of(professional, starts_at: now + 3.days, status: "checked_in")

        described_class.call(professional:)

        expect(professional.reload.archived_at).to eq(now)
        expect(events("professional.archived").size).to eq(1)
      end
    end

    it "la cita que empieza justo ahora todavía no terminó: no archiva", :aggregate_failures do
      with_tenant(organization) do
        professional = create(:professional, company:)
        appointment_of(professional, starts_at: now)

        expect(refusal(professional)).to have_attributes(upcoming_count: 1, next_starts_at: now)
        expect(professional.reload.archived_at).to be_nil
      end
    end

    it "una cita agendada que empezó hace 15 minutos y termina en 45, sin check-in: no archiva", :aggregate_failures do
      with_tenant(organization) do
        professional = create(:professional, company:)
        appointment_of(professional, starts_at: now - 15.minutes, ends_at: now + 45.minutes)

        expect(refusal(professional)).to have_attributes(upcoming_count: 1, next_starts_at: now - 15.minutes)
        expect(professional.reload.archived_at).to be_nil
      end
    end

    it "una cita agendada que terminó hace un minuto: archiva" do
      with_tenant(organization) do
        professional = create(:professional, company:)
        appointment_of(professional, starts_at: now - 31.minutes, ends_at: now - 1.minute)

        described_class.call(professional:)

        expect(professional.reload.archived_at).to eq(now)
      end
    end

    it "una cita en curso con check-in ya no está por ocurrir: archiva" do
      with_tenant(organization) do
        professional = create(:professional, company:)
        appointment_of(professional, starts_at: now - 15.minutes, ends_at: now + 45.minutes, status: "checked_in")

        described_class.call(professional:)

        expect(professional.reload.archived_at).to eq(now)
      end
    end

    it "las citas de otro profesional no cuentan" do
      with_tenant(organization) do
        professional = create(:professional, company:)
        appointment_of(create(:professional, company:), starts_at: now + 1.day)

        described_class.call(professional:)

        expect(professional.reload.archived_at).to eq(now)
      end
    end

    it "las citas de otra organización no cuentan" do
      other_organization = create(:organization)
      with_tenant(other_organization) { create(:appointment, starts_at: now + 1.day) }
      with_tenant(organization) do
        professional = create(:professional, company:)

        described_class.call(professional:)

        expect(professional.reload.archived_at).to eq(now)
      end
    end
  end
end
