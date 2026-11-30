require "rails_helper"

# A customer's whole history (and figures) at a branch: staff who read the branch's agenda. A professional only sees their
# own appointments, so they do not read a customer's history.
RSpec.describe Appointments::AppointmentPolicy do
  let(:world) { build_access_world }

  before { with_tenant(world.organization) { Modules::Enable.call(company: world.company_a, key: "appointments") } }

  def member_of(role)
    case role
    when "company_manager" then user_with_role(role, world, company: world.company_a)
    when "branch_manager", "receptionist", "professional" then user_with_role(role, world, branch: world.branch_a1)
    else user_with_role(role, world)
    end
  end

  def customer_history_for(user, branch: world.branch_a1)
    policy = described_class.new(access_principal_for(user, world.organization), branch)
    Tenancy.with_context(organization: world.organization, company: branch.company, branch:) { policy.customer_history? }
  end

  describe "#customer_history?" do
    it "lo leen quienes ven la agenda de la sucursal; ni el profesional ni los roles de organización" do
      roles = %w[org_owner org_admin company_manager branch_manager receptionist professional]

      expect(roles.to_h { [ it, customer_history_for(member_of(it)) ] }).to eq(
        "org_owner" => false, "org_admin" => false, "company_manager" => true,
        "branch_manager" => true, "receptionist" => true, "professional" => false
      )
    end

    it "un receptionist de A1 no lee el historial en A2" do
      expect(customer_history_for(member_of("receptionist"), branch: world.branch_a2)).to be(false)
    end
  end
end
