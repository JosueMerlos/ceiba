require "rails_helper"

# The trigger is DEFERRED: it only runs at a real COMMIT, so this spec cannot use transactional fixtures.
RSpec.describe "Un solo dueño por organización" do
  self.use_transactional_tests = false

  let!(:organization) { create(:organization) }
  let!(:users) { create_list(:user, 3) }
  let(:owner_role) { Access::Role.find_by!(key: "org_owner") }
  let(:admin_role) { Access::Role.find_by!(key: "org_admin") }

  after do
    purge_organizations(organization, user_ids: users.map(&:id))
    Identity::User.where(id: users.map(&:id)).delete_all
  end

  def insert_membership(user, role)
    connection = ApplicationRecord.connection
    values = [ organization.id, user.id, role.id, "organization" ].map { |value| connection.quote(value) }.join(", ")
    connection.execute("INSERT INTO memberships (organization_id, user_id, role_id, scope_level, created_at, updated_at) VALUES (#{values}, now(), now())")
  end

  def owner_count
    with_tenant(organization) { Access::Membership.where(role: owner_role).count }
  end

  def in_parallel(*tasks)
    barrier = Concurrent::CyclicBarrier.new(tasks.size)
    tasks.map do |task|
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          with_tenant(organization) do
            raise "barrier timeout" unless barrier.wait(30)

            task.call
          end
          :ok
        rescue ActiveRecord::RecordNotUnique
          :rejected
        end
      end
    end.map(&:value)
  end

  it "rechaza al confirmar un segundo dueño insertado por SQL directo" do
    with_tenant(organization) { insert_membership(users[0], owner_role) }

    expect { with_tenant(organization) { insert_membership(users[1], owner_role) } }.to raise_error(ActiveRecord::RecordNotUnique, /single_org_owner|ya tiene dueño/)
    expect(owner_count).to eq(1)
  end

  it "permite cambiar de dueño dentro de una transacción" do
    with_tenant(organization) do
      insert_membership(users[0], owner_role)
      insert_membership(users[1], admin_role)
    end

    with_tenant(organization) do
      Access::Membership.find_by!(user_id: users[1].id).update!(role: owner_role)
      Access::Membership.find_by!(user_id: users[0].id).update!(role: admin_role)
    end

    expect(owner_count).to eq(1)
  end

  it "con dos altas de dueño simultáneas confirma exactamente una" do
    results = in_parallel(-> { insert_membership(users[0], owner_role) }, -> { insert_membership(users[1], owner_role) })

    expect(results).to contain_exactly(:ok, :rejected)
    expect(owner_count).to eq(1)
  end

  it "sigue contando con la seguridad por filas activa" do
    OwnerConnection.with { |owner| owner.enable_tenant_rls(:memberships) }
    with_tenant(organization) { insert_membership(users[0], owner_role) }

    expect { with_tenant(organization) { insert_membership(users[1], owner_role) } }.to raise_error(ActiveRecord::RecordNotUnique)
  ensure
    OwnerConnection.with { |owner| owner.disable_tenant_rls(:memberships) }
  end

  it "un rol que no es el de dueño no espera el bloqueo de la organización" do
    locked = Concurrent::Event.new
    release = Concurrent::Event.new
    holder = Thread.new do
      ApplicationRecord.connection_pool.with_connection do
        ApplicationRecord.transaction do
          ApplicationRecord.connection.execute("SELECT 1 FROM organizations WHERE id = #{ApplicationRecord.connection.quote(organization.id)} FOR NO KEY UPDATE")
          locked.set
          release.wait(30)
        end
      end
    end
    locked.wait(30)

    expect do
      with_tenant(organization) do
        ApplicationRecord.connection.execute("SET LOCAL lock_timeout = '2s'")
        insert_membership(users[0], admin_role)
      end
    end.not_to raise_error
  ensure
    release&.set
    holder&.join
  end

  it "la migración se niega con dos dueños previos y deja los datos como estaban" do
    require Dir[Rails.root.join("packs/platform/access/db/migrate/*_enforce_single_org_owner.rb")].sole
    OwnerConnection.with { |owner| owner.execute("ALTER TABLE memberships DISABLE TRIGGER enforce_single_org_owner") }
    with_tenant(organization) { users.first(2).each { insert_membership(it, owner_role) } }

    expect { EnforceSingleOrgOwner.new.check_existing_owners! }.to raise_error(/#{organization.id}/)
    expect(owner_count).to eq(2)
  ensure
    OwnerConnection.with { |owner| owner.execute("ALTER TABLE memberships ENABLE TRIGGER enforce_single_org_owner") }
  end
end

RSpec.describe Access::GrantRole do # rubocop:disable RSpec/SpecFilePathFormat
  self.use_transactional_tests = false

  let!(:organization) { create(:organization) }
  let!(:users) { create_list(:user, 2) }

  after do
    purge_organizations(organization, user_ids: users.map(&:id))
    Identity::User.where(id: users.map(&:id)).delete_all
  end

  it "no oculta el rechazo de un segundo dueño concedido fuera de otra transacción" do
    described_class.call(user: users[0], role_key: "org_owner", organization:)

    expect { described_class.call(user: users[1], role_key: "org_owner", organization:) }.to raise_error(ActiveRecord::RecordNotUnique)
  end
end
