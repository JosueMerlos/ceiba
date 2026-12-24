require "rails_helper"

# Real race between two browsers on the same link, with committed transactions.
RSpec.describe "Aceptar dos veces a la vez" do
  self.use_transactional_tests = false

  let!(:world) { build_access_world }
  let!(:owner) { user_with_role("org_owner", world) }

  after do
    emails = [ owner.email, "nueva@ceiba.test" ]
    ids = Identity::User.where(email: emails).ids
    purge_organizations(world.organization, user_ids: ids)
    Identity::Session.where(user_id: ids).delete_all
    Identity::User.where(id: ids).delete_all
  end

  it "queda una cuenta y un acceso" do
    _invitation, token = invite!(organization: world.organization, by: owner, branch_id: world.branch_a1.id)
    barrier = Concurrent::CyclicBarrier.new(2)

    statuses = Array.new(2) do
      Thread.new do
        browser = open_session
        raise "barrier timeout" unless barrier.wait(30)

        browser.post "/api/v1/invitations/#{token}/accept", params: { full_name: "Persona Nueva", password: "contraseña-muy-segura", privacy_accepted: true }, as: :json
        browser.response.status
      end
    end.map(&:value)

    expect(statuses.count(200)).to eq(1)
    expect(Identity::User.where(email: "nueva@ceiba.test").count).to eq(1)
  end
end
