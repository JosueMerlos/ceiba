require "rails_helper"

# What a key may do: its scopes, inside its organization and where the module is on.
RSpec.describe Access::Principal::ApiKey do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:scopes) { [ "read:appointments" ] }
  let(:principal) { described_class.new(id: SecureRandom.uuid, organization_id: organization.id, scopes:) }

  before { with_tenant(organization) { Modules::Enable.call(company: world.company_a, key: "appointments") } }

  def can?(permission, scope = branch_scope(world.branch_a1)) = with_tenant(organization) { principal.activate!(organization.id).can?(permission, scope) }
  def branch_scope(branch) = Access::Scope.branch(organization_id: organization.id, company_id: branch.company_id, branch_id: branch.id)

  it "con read:appointments lee citas y no las crea" do
    expect([ can?("appointments.appointment.read"), can?("appointments.appointment.create") ]).to eq([ true, false ])
  end

  it "no alcanza una empresa sin Citas activo" do
    expect(can?("appointments.appointment.read", branch_scope(world.branch_b1))).to be(false)
  end

  it "no alcanza otra organización" do
    expect(can?("appointments.appointment.read", Access::Scope.organization(SecureRandom.uuid))).to be(false)
  end

  it "sin activar niega todo" do
    expect(principal.can?("appointments.appointment.read", branch_scope(world.branch_a1))).to be(false)
  end

  it "no se activa en una organización que no es la suya" do
    other = create(:organization)

    expect { with_tenant(other) { principal.activate!(other.id) } }.to raise_error(ArgumentError)
  end

  describe "con todos los scopes" do
    let(:scopes) { Access.api_scopes.keys }

    it "no tiene ningún permiso de la plataforma" do
      platform = Access.permission_keys.select { it.start_with?("platform.") }

      expect(platform.select { can?(it, Access::Scope.organization(organization.id)) }).to eq([])
    end
  end

  it "enmascara los datos personales" do
    expect(principal.masks_pii?).to be(true)
  end
end
