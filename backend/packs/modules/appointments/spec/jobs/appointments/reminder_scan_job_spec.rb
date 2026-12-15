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
