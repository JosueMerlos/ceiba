require "rails_helper"

# The mark's foreign key locks the organization row: with another transaction holding it (a suspension), the person's
# request must not wait. No transactional fixtures: two real connections.
RSpec.describe "Uso diario con la organización bloqueada", type: :request do
  self.use_transactional_tests = false

  let!(:world) { build_access_world }
  let!(:user) { user_with_role("org_admin", world) }

  after do
    purge_organizations([ world.organization ], user_ids: [ user.id ])
    ApplicationRecord.connection.execute("DELETE FROM sessions WHERE user_id = #{ApplicationRecord.connection.quote(user.id)}")
    delete_second_factor_rows(user.id)
    Identity::User.where(id: user.id).delete_all
  end

  it "responde sin esperar y sin marca", :aggregate_failures do # rubocop:disable RSpec/ExampleLength -- a second connection holds the lock
    sign_in(user, password: AuthenticationHelpers::DEFAULT_PASSWORD)
    locked = Queue.new
    release = Queue.new
    holder = Thread.new do
      ApplicationRecord.connection_pool.with_connection do |connection|
        connection.transaction do
          connection.execute("SELECT 1 FROM organizations WHERE id = #{connection.quote(world.organization.id)} FOR UPDATE")
          locked << true
          release.pop
        end
      end
    end
    locked.pop

    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    get "/api/v1/organizations/#{world.organization.id}/companies"
    elapsed = Process.clock_gettime(Process::CLOCK_MONOTONIC) - started
    release << true
    holder.join

    expect(response).to have_http_status(:ok)
    expect(elapsed).to be < 3
    expect(Tenancy.with_context(organization: world.organization) { Access::TeamActivityMark.count }).to eq(0)
  end
end
