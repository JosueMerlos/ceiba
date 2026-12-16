require "rails_helper"

# The token of a signed link is a password for one appointment: the request log line (lograge, through the JSON formatter),
# whatever the answer, must never carry it.
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe "Logs del enlace firmado de una cita" do
  include ActiveSupport::Testing::TimeHelpers

  let(:world) { build_access_world }
  let(:org) { world.organization }
  let(:company) { world.company_a }
  let(:service) { create_in(org, :service, company:, duration_minutes: 30) }
  let(:professional) { create_in(org, :professional, company:) }
  let(:output) { StringIO.new }
  let(:token) do
    with_tenant(org) do
      Modules::Enable.call(company:, key: "appointments")
      Appointments::WeeklySchedule.where(branch_id: world.branch_a1.id, owner_type: "branch").delete_all
      create(:weekly_schedule, branch: world.branch_a1, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
      create(:professional_branch_assignment, professional:, branch: world.branch_a1)
      create(:professional_service, professional:, service:)
      create(:weekly_schedule, branch: world.branch_a1, professional:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
      appointment = Appointments::Book.call(company:, branch: world.branch_a1, customer_id: create(:customer, company:).id, services: [ service ],
                                            professional: Appointments::Availability::ProfessionalChoice.of(professional),
                                            starts_at: Time.utc(2026, 11, 16, 16), source: "public_booking", now: Time.current)
      Appointments::ManageLink.issue!(appointment:, origin: "message", now: Time.current)
    end
  end

  around do |example|
    previous = Lograge.logger
    Lograge.logger = ActiveSupport::Logger.new(output).tap { it.formatter = Observability::JsonLogFormatter.new }
    travel_to(Time.utc(2026, 11, 11, 12)) { example.run }
  ensure
    Lograge.logger = previous
  end

  def manage_path(link = token) = "/api/public/v1/c/#{company.slug}/manage/#{link}"

  it "ver, cancelar y un enlace que no sirve: la línea registra la ruta sin el token", :aggregate_failures do
    get manage_path
    post "#{manage_path}/cancellation", headers: { "Idempotency-Key" => SecureRandom.uuid }, as: :json
    unknown = SecureRandom.urlsafe_base64(32)
    get manage_path(unknown)

    lines = output.string.lines.map { JSON.parse(it) }
    expect(lines.pluck("status")).to eq([ 200, 200, 404 ])
    expect(output.string).not_to include(token, unknown)
    expect(lines.pluck("path").uniq).to contain_exactly("/api/public/v1/c/#{company.slug}/manage/[FILTERED]",
                                                       "/api/public/v1/c/#{company.slug}/manage/[FILTERED]/cancellation")
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
