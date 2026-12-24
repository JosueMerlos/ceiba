require "rails_helper"

# Real races between two requests, with committed transactions.
RSpec.describe "Claves de API pedidas a la vez" do
  self.use_transactional_tests = false

  let!(:world) { build_access_world }
  let!(:owner) { user_with_role("org_owner", world) }
  let!(:actor) { access_principal_for(owner, world.organization) }

  before { Identity::UserTotpCredential.create!(user_id: owner.id, secret: ROTP::Base32.random, enabled_at: Time.current) }

  after do
    purge_organizations(world.organization, user_ids: [ owner.id ])
    Identity::UserTotpCredential.where(user_id: owner.id).delete_all
    Identity::User.where(id: owner.id).delete_all
  end

  # Both threads ask at the same instant; a refused one returns its error class.
  def at_once(&request)
    barrier = Concurrent::CyclicBarrier.new(2)
    Array.new(2) do
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          raise "barrier timeout" unless barrier.wait(30)

          with_tenant(world.organization) { request.call }
          :ok
        rescue Access::ApiKeys::Errors::Base => error
          error.class
        end
      end
    end.map(&:value)
  end

  def create_key = Access::ApiKeys::Create.call(actor:, name: "Sitio web", scopes: [ "read:appointments" ])
  def active_count = with_tenant(world.organization) { Access::ApiKey.active.count }

  it "dos altas con una clave activa dejan dos" do
    with_tenant(world.organization) { create_key }

    results = at_once { create_key }

    expect(results).to contain_exactly(:ok, Access::ApiKeys::Errors::LimitReached)
    expect(active_count).to eq(2)
  end

  it "dos rotaciones de la misma clave dejan una sola nueva" do
    id = with_tenant(world.organization) { create_key.key.id }

    results = at_once { Access::ApiKeys::Rotate.call(actor:, id:) }

    expect(results).to contain_exactly(:ok, Access::ApiKeys::Errors::NotRotatable)
    expect(active_count).to eq(2)
  end
end
