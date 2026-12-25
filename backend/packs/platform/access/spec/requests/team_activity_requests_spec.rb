require "rails_helper"

# Which requests count as "this person used the panel today".
RSpec.describe "Uso diario del equipo", type: :request do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:user) { user_with_role("org_admin", world) }

  def path(organization = self.organization) = "/api/v1/organizations/#{organization.id}/companies"

  def marked(organization = self.organization)
    Tenancy.with_context(organization:) { Access::TeamActivityMark.pluck(:user_id) }
  end

  it "una persona con dos sesiones y varias lecturas cuenta una vez" do
    2.times do
      sign_in(user)
      3.times { get path }
    end

    expect(marked).to eq([ user.id ])
  end

  it "no cuenta a quien no es miembro", :aggregate_failures do
    sign_in(create(:user))

    get path

    expect(response).to have_http_status(:not_found)
    expect(marked).to eq([])
  end

  it "no cuenta en una organización suspendida", :aggregate_failures do
    sign_in(user)
    Tenancy::ChangeOrganizationStatus.suspend(organization_id: organization.id, reason: "Impago")

    get path

    expect(response).to have_http_status(:forbidden)
    expect(marked).to eq([])
  end

  it "no cuenta sin sesión", :aggregate_failures do
    get path

    expect(response).to have_http_status(:unauthorized)
    expect(marked).to eq([])
  end

  it "quien es de dos organizaciones cuenta solo en la que entró", :aggregate_failures do
    other = build_access_world
    create_in(other.organization, :membership, user_id: user.id)
    sign_in(user)

    get path

    expect(marked).to eq([ user.id ])
    expect(marked(other.organization)).to eq([])
  end

  it "una clave de API no cuenta", :aggregate_failures do
    booking = build_bookable_world
    key = issue_api_key(booking.world.organization)

    get "/api/v1/organizations/#{booking.world.organization.id}/companies/#{booking.world.company_a.id}/appointments/services", headers: key.headers

    expect(response).to have_http_status(:ok)
    expect(marked(booking.world.organization)).to eq([])
  end

  it "el modo soporte no cuenta", :aggregate_failures do
    target = new_support_organization
    operator = create(:platform_staff, :enrolled)
    staff_browser = open_session
    csrf = sign_in_staff(operator, browser: staff_browser)
    support = enter_support(staff_browser, csrf, target[:organization].id)

    support.browser.get path(target[:organization]), headers: support.headers

    expect(support.browser.response).to have_http_status(:ok)
    expect(marked(target[:organization])).to eq([])
  end

  it "un fallo al marcar no cambia la respuesta", :aggregate_failures do
    allow(Access::TeamActivityMark).to receive(:create!).and_raise(ActiveRecord::StatementInvalid, "sin base")
    sign_in(user)

    get path

    expect(response).to have_http_status(:ok)
    expect(marked).to eq([])
  end
end
