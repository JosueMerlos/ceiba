require "rails_helper"

# Real races between two requests, with committed transactions.
RSpec.describe "Cambios simultáneos en el equipo" do
  self.use_transactional_tests = false

  let!(:world) { build_access_world }
  let!(:owner) { user_with_role("org_owner", world) }
  let!(:first) { user_with_role("org_admin", world) }
  let!(:second) { user_with_role("org_admin", world) }

  let(:ids_to_purge) { [ owner, first, second ].map(&:id) }

  after do
    ids = ids_to_purge
    purge_organizations(world.organization, user_ids: ids)
    [ Identity::Session, Identity::UserBackupCode, Identity::UserTotpCredential ].each { _1.where(user_id: ids).delete_all }
    delete_second_factor_rows(ids)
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

  # A request caches its reads; what another request commits meanwhile must still count after the lock.
  def promoted_meanwhile(membership)
    Thread.new do
      with_tenant(world.organization) { membership.update!(role: Access::Role.find_by!(key: "org_admin"), company_id: nil) }
    end.join
  end

  it "no usa el rol leído antes del candado para decidir sobre un acceso" do
    person = user_with_role("company_manager", world, company: world.company_a)
    ids_to_purge << person.id

    with_tenant(world.organization) do
      ActiveRecord::Base.connection.cache do
        membership = Access::Membership.includes(:role).find(Access::Membership.find_by!(user_id: person.id).id)
        promoted_meanwhile(Access::Membership.find(membership.id))

        expect { Access::Team::LockedMembership.call(actor_id: first.id, membership_id: membership.id) }.to raise_error(Pundit::NotAuthorizedError)
      end
    end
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
