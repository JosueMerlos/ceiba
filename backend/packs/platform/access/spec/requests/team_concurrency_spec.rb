require "rails_helper"

# Real races between two requests, with committed transactions.
RSpec.describe "Cambios simultáneos en el equipo" do
  self.use_transactional_tests = false

  let!(:world) { build_access_world }
  let!(:owner) { user_with_role("org_owner", world) }
  let!(:first) { user_with_role("org_admin", world) }
  let!(:second) { user_with_role("org_admin", world) }

  after do
    ids = [ owner, first, second ].map(&:id)
    purge_organizations(world.organization, user_ids: ids)
    [ Identity::Session, Identity::UserBackupCode, Identity::UserTotpCredential ].each { _1.where(user_id: ids).delete_all }
    Identity::User.where(id: ids).delete_all
  end

  it "de dos transferencias a la vez gana una y queda exactamente un dueño", :aggregate_failures do
    secret = enable_two_factor(owner)
    base = "/api/v1/organizations/#{world.organization.id}"
    # Two different steps, so neither is refused as a repeated code and only the ownership decides.
    codes = [ ROTP::TOTP.new(secret).now, ROTP::TOTP.new(secret).at(Time.current + 30) ]
    sessions = [ first, second ].map do |recipient|
      browser = open_session
      [ browser, sign_in(owner, browser:).csrf_headers, recipient ]
    end
    barrier = Concurrent::CyclicBarrier.new(2)

    statuses = sessions.zip(codes).map do |(browser, headers, recipient), totp_code|
      Thread.new do
        raise "barrier timeout" unless barrier.wait(30)

        browser.post "#{base}/ownership_transfer", params: { user_id: recipient.id, organization_name: world.organization.name, totp_code: }, headers:, as: :json
        browser.response.status
      end
    end.map(&:value)

    owners = with_tenant(world.organization) { Access::Membership.joins(:role).where(roles: { key: "org_owner" }).pluck(:user_id) }
    expect(statuses.sort).to eq([ 200, 403 ])
    expect(owners.size).to eq(1)
    expect([ first.id, second.id ]).to include(owners.sole)
  end
end
