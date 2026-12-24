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

  # Stands for the mail delivery, which keeps the row locked while it talks to the server. Returns the seconds the block took.
  def while_the_row_is_held
    held = Concurrent::Event.new
    answered = Concurrent::Event.new
    delivery = Thread.new do
      with_tenant(world.organization) do
        Access::Invitation.transaction do
          Access::Invitation.lock.sole
          held.set
          answered.wait(5)
        end
      end
    end
    held.wait(5)

    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    yield
    Process.clock_gettime(Process::CLOCK_MONOTONIC) - started
  ensure
    answered.set
    delivery&.join
  end

  def signed_in_owner
    browser = open_session
    [ browser, sign_in(owner, browser:).csrf_headers ]
  end

  # Two owner sessions ask at the same instant; returns both statuses.
  def transfer_at_once(recipients, codes)
    requests = recipients.zip(codes).map { |recipient, totp_code| [ *signed_in_owner, { user_id: recipient.id, organization_name: world.organization.name, totp_code: } ] }
    barrier = Concurrent::CyclicBarrier.new(2)

    requests.map do |browser, headers, params|
      Thread.new do
        raise "barrier timeout" unless barrier.wait(30)

        browser.post "/api/v1/organizations/#{world.organization.id}/ownership_transfer", params:, headers:, as: :json
        browser.response.status
      end
    end.map(&:value)
  end

  it "volver a invitar un correo cuyo envío está en curso responde sin esperar" do
    invite!(organization: world.organization, by: owner, branch_id: world.branch_a1.id)
    headers = sign_in(owner).csrf_headers
    waited = while_the_row_is_held do
      post "/api/v1/organizations/#{world.organization.id}/invitations",
        params: { email: "nueva@ceiba.test", full_name: "Persona Nueva", role_key: "receptionist", company_id: world.company_a.id, branch_id: world.branch_a1.id },
        headers:, as: :json
    end

    expect(response.parsed_body["code"]).to eq("invitation.already_pending")
    expect(waited).to be < 3
  end

  it "de dos transferencias a la vez gana una y queda exactamente un dueño", :aggregate_failures do
    secret = enable_two_factor(owner)
    # Two different steps, so neither is refused as a repeated code and only the ownership decides.
    statuses = transfer_at_once([ first, second ], [ ROTP::TOTP.new(secret).now, ROTP::TOTP.new(secret).at(Time.current + 30) ])

    owners = with_tenant(world.organization) { Access::Membership.joins(:role).where(roles: { key: "org_owner" }).pluck(:user_id) }
    expect(statuses.sort).to eq([ 200, 403 ])
    expect(owners.size).to eq(1)
    expect([ first.id, second.id ]).to include(owners.sole)
  end
end
