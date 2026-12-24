require "rails_helper"

RSpec.describe Access::Principal::PlatformStaff do
  subject(:principal) { described_class.new(id: "s-1", email: "operador@ceiba.test", full_name: "Operador") }

  it "es un principal propio para la auditoría" do
    expect([ principal.kind, principal.actor_type, principal.id ]).to eq([ :platform_staff, "platform_staff", "s-1" ])
  end

  it "no tiene ningún permiso de la matriz" do
    scope = Access::Scope.organization(SecureRandom.uuid)

    expect(principal.can?("platform.branch.read", scope)).to be(false)
    expect { principal.can?("platform.nada.existe", scope) }.to raise_error(Access::UnknownPermission)
  end
end
