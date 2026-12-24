# An organization with a bookable week and API keys to call it with.
module ApiKeyHelpers
  Key = Data.define(:id, :token) do
    def headers = { "Authorization" => "Bearer #{token}" }
  end

  ALL_SCOPES = %w[read:appointments write:appointments].freeze
  # Recognizable values: none of them may ever come back to a key.
  CUSTOMER_SECRETS = { full_name: "Zoraida Irreconocible", phone_e164: "+50588887777", email: "zoraida.secreta@ceiba.test",
                       notes: "Alergia confidencial al latex" }.freeze
  Booking = Data.define(:world, :service, :professional, :customer)

  def issue_api_key(organization, scopes: ALL_SCOPES, **attributes)
    generated = Access::ApiKeys::Token.generate
    record = create_in(organization, :api_key, scopes:, token_digest: generated.digest, prefix: generated.prefix, **attributes)
    Key.new(id: record.id, token: generated.token)
  end

  # Company A books on Mondays, 09:00 to 17:00 (America/Managua). Freeze the clock before Monday 16 November 2026.
  def build_bookable_world
    world = build_access_world
    organization = world.organization
    with_tenant(organization) { Modules::Enable.call(company: world.company_a, key: "appointments") }
    service = create_in(organization, :service, company: world.company_a, duration_minutes: 30)
    professional = create_in(organization, :professional, company: world.company_a)
    customer = create_in(organization, :customer, company: world.company_a, **CUSTOMER_SECRETS)
    create_in(organization, :professional_branch_assignment, professional:, branch: world.branch_a1)
    create_in(organization, :professional_service, professional:, service:)
    with_tenant(organization) { Appointments::WeeklySchedule.where(branch_id: world.branch_a1.id, owner_type: "branch").delete_all }
    [ nil, professional ].each do |owner|
      create_in(organization, :weekly_schedule, branch: world.branch_a1, professional: owner, weekday: 1, starts_at_local: "09:00", ends_at_local: "17:00")
    end
    Booking.new(world:, service:, professional:, customer:)
  end
end

RSpec.configure { |config| config.include ApiKeyHelpers, type: :request }
