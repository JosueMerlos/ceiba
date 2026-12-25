require "rails_helper"

# Every read that crosses organizations runs with no organization in context. With row security enforced, one that does not go
# through its privileged function gets zero rows and no error, so each must find rows in two organizations here.
RSpec.describe "Lecturas entre organizaciones con seguridad por filas activa" do # rubocop:disable RSpec/DescribeClass
  include TenancyHelpers

  self.use_transactional_tests = false

  let(:organization) { create(:organization) }
  let(:other) { create(:organization) }
  let(:organizations) { [ organization, other ] }
  let(:ids) { organizations.map(&:id) }
  let(:user) { create(:user) }

  around do |example|
    with_row_security(:outbox_events, :memberships, :invitations, :api_keys, :companies, :branches) { example.run }
  ensure
    purge_organizations(organizations, user_ids: [ user.id ])
    delete_committed_identity_rows
  end

  before do
    raise "quedó un tenant fijado en la conexión" if ApplicationRecord.connection.select_value("SELECT current_setting('#{Tenancy::SETTING}', true)").present?
  end

  describe "outbox" do
    before { organizations.each { |org| create_in(org, :outbox_event, published_at: nil, occurred_at: 2.minutes.ago) } }

    it "el relay publica los eventos de todas las organizaciones" do
      expect(Events::Relay.call).to eq(2)
      expect(organizations.map { |org| with_tenant(org) { Events::OutboxEvent.pending.count } }).to eq([ 0, 0 ])
    end

    it "el relay salta, sin esperar, el evento que otra transacción tiene bloqueado" do
      locked = with_tenant(organization) { Events::OutboxEvent.pick(:id) }

      holding_a_row_lock(organization, locked) { expect(Events::Relay.call).to eq(1) }

      expect(with_tenant(organization) { Events::OutboxEvent.pending.pluck(:id) }).to eq([ locked ])
    end

    # Another connection keeps the event locked while the block runs.
    def holding_a_row_lock(org, event_id)
      locked = Queue.new
      release = Queue.new
      holder = Thread.new do
        Tenancy.with_context(organization: org) do
          Events::OutboxEvent.lock.find(event_id)
          locked << true
          release.pop
        end
      end
      locked.pop(timeout: 5) or raise "no se tomó el bloqueo"
      yield
    ensure
      release << true
      holder&.join
    end

    it "el relay toma lotes acotados hasta vaciar lo pendiente" do
      expect(Events::Relay.call(batch_size: 1)).to eq(2)
    end

    it "el lag cuenta los pendientes de todas las organizaciones y la edad del más antiguo" do
      expect(Events::OutboxLag.measure).to include(pending: 2, oldest_age_seconds: be >= 120)
    end
  end

  describe "membresías y dueños" do
    before do
      organizations.each { |org| create_in(org, :membership, role_key: "org_owner", user_id: user.id) }
    end

    it "encuentra las organizaciones del usuario" do
      expect(Access::MembershipDirectory.organization_ids_for(user.id)).to match_array(ids)
    end

    it "sabe que el usuario tiene un rol en alguna organización, que es lo que exige el segundo factor" do
      expect(Access::MembershipDirectory.holds_role?(user.id, [ "org_owner" ])).to be(true)
      expect(Access::MembershipDirectory.holds_role?(user.id, [ "receptionist" ])).to be(false)
    end

    it "encuentra los dueños de varias organizaciones y las organizaciones de un dueño" do
      expect(Access::OrganizationOwners.user_ids_by_organization(ids)).to eq(ids.index_with(user.id))
      expect(Access::OrganizationOwners.organization_ids_owned_by([ user.id ])).to match_array(ids)
    end
  end

  describe "invitaciones al dueño" do
    before do
      organizations.each { |org| create_in(org, :invitation, role_key: "org_owner") }
    end

    it "resume las invitaciones abiertas de varias organizaciones" do
      summaries = Access::OwnerInvitations.summaries(ids)

      expect(summaries.keys).to match_array(ids)
      expect(summaries.values.map(&:status)).to eq([ "pending", "pending" ])
    end

    it "sabe qué organizaciones esperan a su dueño" do
      expect(Access::OwnerInvitations.unaccepted_organization_ids).to match_array(ids)
    end
  end

  describe "claves de API" do # rubocop:disable RSpec/MultipleMemoizedHelpers -- two organizations and their rows
    let(:tokens) { organizations.map { Access::ApiKeys::Token.generate } }

    before do
      organizations.zip(tokens).each { |org, generated| create_in(org, :api_key, token_digest: generated.digest, created_by_user_id: user.id) }
    end

    it "autentica la clave de cada organización" do
      principals = tokens.map { Access::ApiKeyAuthentication.call(it.token) }

      expect(principals.map(&:organization_id)).to eq(ids)
      expect(principals.map(&:scopes)).to all(eq([ "read:appointments" ]))
    end

    it "una clave revocada o vencida no entra" do
      with_tenant(organization) { Access::ApiKey.update_all(revoked_at: Time.current) }
      with_tenant(other) { Access::ApiKey.update_all(expires_at: 1.minute.ago) }

      expect(tokens.map { Access::ApiKeyAuthentication.call(it.token) }).to eq([ nil, nil ])
    end
  end

  describe "empresas" do # rubocop:disable RSpec/MultipleMemoizedHelpers -- two organizations and their rows
    let!(:companies) do
      organizations.map do |org|
        with_tenant(org) { create(:company).tap { |company| create(:branch, company:) } }
      end
    end

    it "encuentra una empresa por su enlace público, sin contexto" do
      found = companies.map { Tenancy::PublicDirectory.company_by_slug(it.slug) }

      expect(found.map { it[:company].id }).to eq(companies.map(&:id))
      expect(found.map { it[:organization].id }).to eq(ids)
    end

    it "sabe que un enlace está ocupado y no lo sugiere" do
      slug = companies.first.slug

      result = Tenancy::SlugAvailability.call(slug)

      expect([ result.available, result.reason ]).to eq([ false, "taken" ])
      expect(result.suggestions).not_to include(slug)
    end

    it "el listado del operador muestra enlaces y conteos, y busca por enlace" do
      rows, = Backoffice::OrganizationDirectory.page
      listed = rows.select { ids.include?(it[:id]) }

      expect(listed.map { [ it[:companies_count], it[:branches_count] ] }).to eq([ [ 1, 1 ], [ 1, 1 ] ])
      expect(listed.flat_map { it[:slugs] }).to match_array(companies.map(&:slug))

      found, = Backoffice::OrganizationDirectory.page(query: companies.last.slug)
      expect(found.map { it[:id] }).to eq([ other.id ])
    end
  end
end
