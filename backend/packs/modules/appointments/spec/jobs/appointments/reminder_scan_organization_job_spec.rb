require "rails_helper"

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
