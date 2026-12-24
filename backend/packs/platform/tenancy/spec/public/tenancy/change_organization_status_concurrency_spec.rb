require "rails_helper"

# Real race: two suspensions in their own threads and committed transactions must leave a single event.
RSpec.describe Tenancy::ChangeOrganizationStatus do # rubocop:disable RSpec/SpecFilePathFormat
  self.use_transactional_tests = false

  let!(:organization) { create(:organization) }

  after { purge_organizations(organization) }

  it "con dos suspensiones simultáneas cambia el estado una vez y deja un solo evento" do
    barrier = Concurrent::CyclicBarrier.new(2)

    results = Array.new(2) do
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          raise "barrier timeout" unless barrier.wait(30)

          described_class.suspend(organization_id: organization.id, reason: "a la vez").changed
        end
      end
    end.map(&:value)

    expect(results).to contain_exactly(true, false)
    expect(with_tenant(organization) { ApplicationRecord.connection.select_value("SELECT count(*) FROM audit_events WHERE action = 'organization.suspended'") }).to eq(1)
  end
end
