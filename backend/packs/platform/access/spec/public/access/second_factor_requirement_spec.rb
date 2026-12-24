require "rails_helper"

# Which roles cannot sign in without a second factor, as identity asks it (registered by this pack at boot).
RSpec.describe "Quién necesita el segundo paso" do
  let(:world) { build_access_world }

  def required?(user) = Identity::SecondFactorRequirement.required?(user.id)

  def member(role)
    scope = { "company_manager" => { company: world.company_a } }.fetch(role) do
      %w[org_owner org_admin].include?(role) ? {} : { branch: world.branch_a1 }
    end
    user_with_role(role, world, **scope)
  end

  it "lo exige a dueño y administrador, y no a los demás roles", :aggregate_failures do
    expect(required?(member("org_owner"))).to be(true)
    expect(required?(member("org_admin"))).to be(true)
    %w[company_manager branch_manager receptionist professional].each do |role|
      expect(required?(member(role))).to be(false), role
    end
  end

  it "quien es recepción en una organización y administrador en otra lo necesita" do
    person = member("receptionist")
    user_with_role("org_admin", build_access_world, user: person)

    expect(required?(person)).to be(true)
  end
end
