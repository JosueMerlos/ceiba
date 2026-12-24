require "rails_helper"

# A GET runs in a READ-ONLY transaction, and the last use of a key is written on it. No transactional fixtures: the real
# BEGIN is what is observed.
RSpec.describe "Último uso de una clave en una lectura" do
  self.use_transactional_tests = false

  let!(:world) { build_access_world }
  let!(:creator) { create(:user) } # committed for real here, so it is removed by hand
  let!(:key) { issue_api_key(world.organization, created_by_user_id: creator.id) }

  before { with_tenant(world.organization) { Modules::Enable.call(company: world.company_a, key: "appointments") } }

  after do
    purge_organizations([ world.organization ], user_ids: [ creator.id ])
    Identity::User.where(id: creator.id).delete_all
  end

  it "queda anotado aunque el GET sea de solo lectura" do
    get "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/appointments/services", headers: key.headers

    expect(response).to have_http_status(:ok)
    expect(with_tenant(world.organization) { Access::ApiKey.find(key.id).last_used_at }).to be_present
  end

  it "no intenta escribirlo otra vez dentro del mismo minuto" do
    path = "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/appointments/services"
    get path, headers: key.headers
    writes = []
    counter = ->(*, payload) { writes << payload[:sql] if payload[:sql].start_with?(%(UPDATE "api_keys")) }

    ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { get path, headers: key.headers }

    expect(writes).to be_empty
  end
end
