require "rails_helper"

RSpec.describe Tenancy, ".each_operating_organization" do # rubocop:disable RSpec/SpecFilePathFormat
  let!(:first) { create(:organization) }
  let!(:second) { create(:organization, status: "suspended") }

  it "entrega cada organización activa o suspendida, sin fijar el contexto" do
    seen = []

    described_class.each_operating_organization { |organization| seen << [ organization.id, ActsAsTenant.current_tenant ] }

    expect(seen).to include([ first.id, nil ], [ second.id, nil ])
  end

  it "el fallo de una organización no deja sin atender a las demás y se relanza al final" do
    seen = []

    expect do
      described_class.each_operating_organization do |organization|
        seen << organization.id
        raise "falla la primera atendida" if seen.one?
      end
    end.to raise_error(RuntimeError, "falla la primera atendida")

    expect(seen).to contain_exactly(first.id, second.id)
  end

  it "reporta los fallos posteriores al primero, que de otro modo se perderían" do
    allow(Rails.error).to receive(:report)

    expect do
      described_class.each_operating_organization { |organization| raise "falla #{organization.id}" }
    end.to raise_error(RuntimeError)

    expect(Rails.error).to have_received(:report).once
  end

  it "cubre todos los estados: un estado nuevo no puede quedar sin purgar" do
    Tenancy::Organization.statuses.each_key { |status| create(:organization, status:) }
    seen = []

    described_class.each_operating_organization { |organization| seen << organization.status }

    expect(seen.uniq).to match_array(Tenancy::Organization.statuses.keys)
  end
end
