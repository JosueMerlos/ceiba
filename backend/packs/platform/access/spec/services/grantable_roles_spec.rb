require "rails_helper"

RSpec.describe Access::GrantableRoles do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:other_company) { create_in(organization, :company) }
  let(:branch) { with_tenant(organization) { create(:branch, company:) } }
  let(:sibling) { with_tenant(organization) { create(:branch, company:) } }
  let(:inviter) { create(:user) }

  def member(role_key, company_id: nil, branch_id: nil)
    create_in(organization, :membership, user_id: inviter.id, role_key:, company_id:, branch_id:)
  end

  # What the inviter may grant at each destination: { organization:, company:, branch: }.
  def grantable(destination_company: company, destination_branch: branch)
    with_tenant(organization) do
      {
        organization: described_class.for_user(inviter.id),
        company: described_class.for_user(inviter.id, company_id: destination_company.id),
        branch: described_class.for_user(inviter.id, company_id: destination_branch.company_id, branch_id: destination_branch.id)
      }
    end
  end

  it "el dueño puede dar cualquier rol menos Dueño" do
    member("org_owner")

    expect(grantable).to eq(organization: %w[org_admin], company: %w[company_manager], branch: %w[branch_manager receptionist professional])
  end

  it "el administrador de la organización da solo roles de empresa y de sucursal" do
    member("org_admin")

    expect(grantable).to eq(organization: [], company: %w[company_manager], branch: %w[branch_manager receptionist professional])
  end

  it "el gerente de empresa no invita a un par y solo alcanza su empresa" do
    member("company_manager", company_id: company.id)

    expect(grantable).to eq(organization: [], company: [], branch: %w[branch_manager receptionist professional])
    with_tenant(organization) do
      other_branch = create(:branch, company: other_company)
      expect(described_class.for_user(inviter.id, company_id: other_company.id, branch_id: other_branch.id)).to eq([])
    end
  end

  it "el gerente de sucursal solo da recepción y profesional en la suya" do
    member("branch_manager", company_id: company.id, branch_id: branch.id)

    expect(grantable).to eq(organization: [], company: [], branch: %w[receptionist professional])
    expect(grantable(destination_branch: sibling)[:branch]).to eq([])
  end

  it "recepción y profesional no dan nada" do
    member("receptionist", company_id: company.id, branch_id: branch.id)

    expect(grantable.values).to all(be_empty)
  end

  it "suma los alcances de varias membresías" do
    member("branch_manager", company_id: company.id, branch_id: branch.id)
    member("receptionist", company_id: company.id, branch_id: sibling.id)

    expect(grantable[:branch]).to eq(%w[receptionist professional])
    expect(grantable(destination_branch: sibling)[:branch]).to eq([])
  end

  it "sin membresías, como el soporte, no da nada" do
    expect(grantable.values).to all(be_empty)
  end
end
