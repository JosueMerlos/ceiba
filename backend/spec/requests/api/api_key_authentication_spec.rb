require "rails_helper"

# Who is let in with `Authorization: Bearer`, and that the panel cookie never stands in for it.
# rubocop:disable RSpec/MultipleMemoizedHelpers -- the booking world, the key and the paths.
RSpec.describe "Autenticación con clave de API" do
  include ActiveSupport::Testing::TimeHelpers

  before { travel_to Time.utc(2026, 11, 11, 12) }

  let(:booking) { build_bookable_world }
  let(:world) { booking.world }
  let(:organization) { world.organization }
  let(:key) { issue_api_key(organization, scopes: [ "read:appointments" ]) }
  let(:branch_path) { "/api/v1/organizations/#{organization.id}/companies/#{world.company_a.id}/appointments/branches/#{world.branch_a1.id}" }
  let(:agenda_path) { "#{branch_path}/appointments?from=2026-11-16&to=2026-11-16" }
  let(:owner) { user_with_role("org_owner", world) }
  let(:receptionist) { user_with_role("receptionist", world, branch: world.branch_a1) }
  let(:new_appointment) do
    { customer_id: booking.customer.id, service_ids: [ booking.service.id ], professional_id: booking.professional.id, starts_at: "2026-11-16T10:00:00-06:00" }
  end

  def book(headers) = post("#{branch_path}/appointments", params: new_appointment, headers: headers.merge("Idempotency-Key" => SecureRandom.uuid), as: :json)
  def answer = [ response.status, response.parsed_body["code"] ]
  def appointments = with_tenant(organization) { Appointments::Appointment.count }

  it "con una clave válida lee la agenda sin cookie ni CSRF y sin recibir ninguna" do
    get agenda_path, headers: key.headers

    expect(response).to have_http_status(:ok)
    expect(response.headers["Set-Cookie"]).to be_nil
    expect(with_tenant(organization) { Access::ApiKey.find(key.id).last_used_at }).to eq(Time.current)
  end

  it "una clave inválida no cae a la cookie de la recepcionista" do
    sign_in(receptionist)

    [ "Bearer cb_live_#{'x' * 32}", "bearer cb_live_#{'x' * 32}", "BEARER nada", "Bearer", "Bearer " ].each do |authorization|
      get agenda_path, headers: { "Authorization" => authorization }
      expect(answer).to eq([ 401, "auth.unauthenticated" ]), authorization.inspect
    end
  end

  it "Basic u otro esquema se ignora y la sesión sigue valiendo" do
    sign_in(receptionist)

    get agenda_path, headers: { "Authorization" => "Basic abc" }

    expect(response).to have_http_status(:ok)
  end

  it "una clave sin escritura no crea citas aunque venga la cookie de la recepcionista" do
    session = sign_in(receptionist)

    book(key.headers.merge(session.csrf_headers))

    expect(answer).to eq([ 403, "access.forbidden" ])
    expect(appointments).to eq(0)
  end

  it "revocada o apagada, la siguiente petición es 401" do
    get agenda_path, headers: key.headers
    with_tenant(organization) { Access::ApiKey.find(key.id).update!(revoked_at: Time.current) }
    get agenda_path, headers: key.headers
    expect(answer).to eq([ 401, "auth.unauthenticated" ])

    with_tenant(organization) { Access::ApiKey.find(key.id).update!(revoked_at: nil, expires_at: Time.current) }
    get agenda_path, headers: key.headers
    expect(answer).to eq([ 401, "auth.unauthenticated" ])
  end

  it "una rotada funciona junto a la nueva durante 7 días y después no" do
    old = issue_api_key(organization, expires_at: 7.days.from_now)
    fresh = issue_api_key(organization)
    statuses = -> { [ old, fresh ].map { |one| get(agenda_path, headers: one.headers) && response.status } }

    travel 7.days - 1.hour
    expect(statuses.call).to eq([ 200, 200 ])

    travel 1.hour + 1.second
    expect(statuses.call).to eq([ 401, 200 ])
  end

  it "la clave de otra organización recibe 404" do
    other = issue_api_key(create(:organization))

    get agenda_path, headers: other.headers

    expect(answer).to eq([ 404, "resource.not_found" ])
  end

  it "con la organización suspendida recibe 403" do
    headers = key.headers
    organization.update!(status: "suspended")

    get agenda_path, headers: headers

    expect(answer).to eq([ 403, "access.organization_suspended" ])
  end

  it "con la cabecera de soporte es 401" do
    get agenda_path, headers: key.headers.merge("X-Ceiba-Support-Grant" => SecureRandom.uuid)

    expect(answer).to eq([ 401, "auth.unauthenticated" ])
  end

  it "no puede aceptar una invitación ni usa la sesión que venga" do
    session = sign_in(owner)
    _invitation, token = invite!(organization:, by: owner, branch_id: world.branch_a1.id)

    post "/api/v1/invitations/#{token}/accept", headers: key.headers.merge(session.csrf_headers), as: :json

    expect(answer).to eq([ 403, "api_key.not_allowed" ])
    expect(with_tenant(organization) { Access::Invitation.sole.accepted_at }).to be_nil
  end

  it "no completa el segundo paso de un ingreso pendiente, que sigue sin gastar" do
    post "/api/v1/auth/login", params: { email: owner.email, password: AuthenticationHelpers::DEFAULT_PASSWORD }, as: :json
    expect(response).to have_http_status(:accepted)
    headers = key.headers.merge("X-CSRF-Token" => response.parsed_body.dig("data", "csrf_token"))

    post "/api/v1/auth/second-factor", params: { totp_code: "000000" }, headers:, as: :json

    expect(answer).to eq([ 403, "api_key.not_allowed" ])
    expect(Identity::PendingSignIn.where(user_id: owner.id, consumed_at: nil).count).to eq(1)
  end

  it "en el back-office, el 404 uniforme aunque venga la cookie de staff" do
    staff = create(:platform_staff, :enrolled)
    sign_in_staff(staff)
    host!(StaffAuthenticationHelpers::HOST)

    get "/api/v1/platform/organizations", headers: key.headers

    expect(answer).to eq([ 404, "route.not_found" ])
  end

  it "tampoco abre los paneles de operador con la cookie de staff" do
    sign_in_staff(create(:platform_staff, :enrolled))
    host!(StaffAuthenticationHelpers::HOST)

    get OperatorTools::SIDEKIQ, headers: key.headers

    expect(response).to have_http_status(:not_found)
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
