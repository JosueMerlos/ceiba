require "rails_helper"

RSpec.describe Appointments::ReminderScanJob do
  include ActiveSupport::Testing::TimeHelpers

  it "es un job del sistema (sin organización) en la cola default" do
    expect(described_class.get_sidekiq_options).to include("queue" => "default", "tenant" => false)
  end

  it "encola un escaneo por organización activa, con su organización y el mismo instante", :aggregate_failures do
    active = create(:organization)
    suspended = create(:organization, status: "suspended")

    travel_to(Time.utc(2026, 12, 9, 21)) { described_class.new.perform }

    jobs = Appointments::ReminderScanOrganizationJob.jobs
    expect(jobs.map { it["organization_id"] }).to include(active.id)
    expect(jobs.map { it["organization_id"] }).not_to include(suspended.id)
    expect(jobs.map { it["args"] }.uniq).to eq([ [ "2026-12-09T21:00:00Z" ] ])
  end

  it "se programa cada 5 minutos" do
    expect(Appointments::Schedule.jobs.fetch("appointments_reminder_scan")).to include("class" => described_class.name, "cron" => "*/5 * * * *")
  end
end

RSpec.describe Appointments::ReminderScanOrganizationJob do
  let(:organization) { create(:organization) }
  let(:starts_at) { Time.utc(2026, 12, 10, 21) }

  # A company with one appointment exactly 24 h after the scan.
  def company_with_appointment(enabled:)
    with_tenant(organization) do
      company = create(:company)
      Modules::Enable.call(company:, key: "appointments") if enabled
      appointment = create(:appointment, professional: create(:professional, company:), starts_at:, ends_at: starts_at + 30.minutes)
      [ company, appointment ]
    end
  end

  it "escanea, en el instante recibido, solo las empresas de su organización con el módulo de citas activo" do
    _, on_appointment = company_with_appointment(enabled: true)
    company_with_appointment(enabled: false)

    described_class.set("organization_id" => organization.id).perform_async("2026-12-09T21:00:00Z")
    described_class.drain

    expect(with_tenant(organization) { Appointments::ReminderDispatch.pluck(:appointment_id, :kind) }).to eq([ [ on_appointment.id, "reminder:24h" ] ])
  end
end
