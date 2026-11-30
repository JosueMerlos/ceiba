require "rails_helper"

# The company-wide overrides listing: the route is asked at the company, but the ROWS are only those of the branches where
# the principal can already read the catalog, so it is the union of the per-branch endpoints and never widens access.
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe Appointments::CompanyServiceOverridePolicy do
  let(:world) { build_access_world }
  let(:branch_a3) { create_in(world.organization, :branch, company: world.company_a) }
  let(:service_a) { create_in(world.organization, :service, company: world.company_a) }
  let(:service_b) { create_in(world.organization, :service, company: world.company_b) }
  let!(:overrides) do
    {
      a1: override_in(service_a, world.branch_a1),
      a2: override_in(service_a, world.branch_a2),
      a3: override_in(service_a, branch_a3),
      b1: override_in(service_b, world.branch_b1)
    }
  end

  before do
    with_tenant(world.organization) do
      [ world.company_a, world.company_b ].each { |company| Modules::Enable.call(company:, key: "appointments") }
    end
  end

  def override_in(service, branch) = create_in(world.organization, :branch_service_override, service:, branch:, duration_minutes: 45)

  def member_of(role, company: world.company_a)
    case role
    when "company_manager" then user_with_role(role, world, company:)
    when "branch_manager", "receptionist", "professional" then user_with_role(role, world, branch: world.branch_a1)
    else user_with_role(role, world)
    end
  end

  def in_company(company, &) = Tenancy.with_context(organization: world.organization, company:, &)

  def index_for(user, company: world.company_a)
    policy = described_class.new(access_principal_for(user, world.organization), Appointments::BranchServiceOverride)
    in_company(company) { policy.index? }
  end

  def resolved_for(user, company: world.company_a)
    principal = access_principal_for(user, world.organization)
    with_tenant(world.organization) do
      in_company(company) do
        relation = Appointments::BranchServiceOverride.where(company_id: company.id)
        described_class::Scope.new(principal, relation).resolve.to_a
      end
    end
  end

  def names_of(records) = records.map { |record| overrides.key(record) }

  describe "#index?" do
    it "abre la ruta a quien lee el catálogo en la empresa o en una de sus sucursales, y a nadie más" do
      roles = %w[org_owner org_admin company_manager branch_manager receptionist professional]

      expect(roles.to_h { [ it, index_for(member_of(it)) ] }).to eq(
        "org_owner" => false, "org_admin" => false, "company_manager" => true,
        "branch_manager" => true, "receptionist" => true, "professional" => true
      )
    end

    it "un rol de sucursal de la empresa A no abre la ruta de la empresa B" do
      expect(index_for(member_of("receptionist"), company: world.company_b)).to be(false)
    end
  end

  describe "Scope#resolve" do
    it "un rol de sucursal ve solo los overrides de SU sucursal de entre las tres de la empresa" do
      %w[branch_manager receptionist professional].each do |role|
        expect(names_of(resolved_for(member_of(role)))).to eq([ :a1 ]), "rol #{role}"
      end
    end

    it "el company_manager ve los de las tres sucursales de su empresa y ninguno de otra" do
      expect(names_of(resolved_for(member_of("company_manager")))).to contain_exactly(:a1, :a2, :a3)
    end

    it "sin permiso de servicios no ve ninguno" do
      expect(resolved_for(member_of("org_admin"))).to eq([])
    end

    it "un rol de sucursal con grants en dos de las tres sucursales ve exactamente esas dos" do
      user = user_with_role("receptionist", world, branch: world.branch_a1)
      user_with_role("receptionist", world, branch: branch_a3, user:)

      expect(names_of(resolved_for(user))).to contain_exactly(:a1, :a3)
    end

    it "con varias membresías, la de company_manager en A no le abre las sucursales de B: solo B1, donde es receptionist" do
      branch_b2 = create_in(world.organization, :branch, company: world.company_b)
      override_in(service_b, branch_b2)
      user = user_with_role("company_manager", world, company: world.company_a)
      user_with_role("receptionist", world, branch: world.branch_b1, user:)

      expect(names_of(resolved_for(user, company: world.company_b))).to eq([ :b1 ])
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
