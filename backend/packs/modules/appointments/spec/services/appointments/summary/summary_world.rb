# One company with a branch in Managua (UTC-6, no DST), one professional and helpers to book at local wall-clock times.
RSpec.shared_context "con un negocio de prueba" do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:, name: "Centro") }
  let(:professional) { create_in(organization, :professional, company:, display_name: "Ana") }
  let(:customer) { create_in(organization, :customer, company:) }

  around { |example| with_tenant(organization) { example.run } }

  before { Modules::Enable.call(company:, key: "appointments") }

  def local(*parts) = ActiveSupport::TimeZone["America/Managua"].local(*parts)

  # Each call takes its own slot of the day unless `at` says otherwise: one professional cannot be double booked.
  let(:free_slots) { Enumerator.produce(local(2026, 11, 2, 0, 15)) { it + 15.minutes } }

  def book(at: nil, status: "completed", who: professional, where: branch, price: nil, services: nil, **attributes)
    start = at || free_slots.next
    appointment = create(:appointment, professional: who, branch: where, customer:, starts_at: start, ends_at: start + 10.minutes, status:, **attributes)
    Array(services).each_with_index do |service, position|
      create(:appointment_service, appointment:, service:, position:, price_minor: price || service.price_minor)
    end
    appointment
  end

  def service(name, price_minor: 20_000) = create(:service, company:, name:, price_minor:)
end
