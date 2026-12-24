require "rails_helper"

# Real connections and COMMITs: what is tested is who waits for whom.
RSpec.describe Tenancy::LockOrganization do
  self.use_transactional_tests = false

  let!(:organization) { create(:organization) }

  after { purge_organizations(organization) }

  # Holds the lock in another connection while the block runs.
  def while_locked
    locked = Concurrent::Event.new
    release = Concurrent::Event.new
    holder = Thread.new { ApplicationRecord.connection_pool.with_connection { hold(locked, release) } }
    locked.wait(30)
    yield
  ensure
    release.set
    holder.join
  end

  def hold(locked, release)
    ApplicationRecord.transaction do
      described_class.call(organization.id)
      locked.set
      release.wait(30)
    end
  end

  def with_short_lock_timeout
    ApplicationRecord.transaction do
      ApplicationRecord.connection.execute("SET LOCAL lock_timeout = '500ms'")
      yield
    end
  end

  it "devuelve la organización bloqueada" do
    ApplicationRecord.transaction { expect(described_class.call(organization.id).id).to eq(organization.id) }
  end

  it "hace esperar a quien pide el mismo bloqueo" do
    while_locked do
      expect { with_short_lock_timeout { described_class.call(organization.id) } }.to raise_error(ActiveRecord::LockWaitTimeout)
    end
  end

  it "no frena las escrituras de la organización" do
    while_locked do
      expect { with_short_lock_timeout { with_tenant(organization) { create(:company) } } }.not_to raise_error
    end
  end

  it "exige una transacción abierta" do
    expect { described_class.call(organization.id) }.to raise_error(ArgumentError, /transacción/)
  end

  it "con una organización inexistente levanta RecordNotFound" do
    expect { ApplicationRecord.transaction { described_class.call(SecureRandom.uuid_v7) } }.to raise_error(ActiveRecord::RecordNotFound)
  end
end
