require "rails_helper"

RSpec.describe Tenancy::Directory, ".operating_organization_ids" do # rubocop:disable RSpec/SpecFilePathFormat
  it "da los ids de todas las organizaciones, activas y suspendidas, sin contexto de tenant", :aggregate_failures do
    active = create(:organization)
    suspended = create(:organization, status: "suspended")

    ids = described_class.operating_organization_ids

    expect(ids).to include(active.id, suspended.id)
    expect(ids).to all(be_a(String))
  end
end
