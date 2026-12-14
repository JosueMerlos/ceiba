require "rails_helper"

RSpec.describe Tenancy::Directory, ".active_organization_ids" do # rubocop:disable RSpec/SpecFilePathFormat
  it "da los ids de las organizaciones activas, sin contexto de tenant, y nunca las suspendidas", :aggregate_failures do
    active = create(:organization)
    other = create(:organization)
    suspended = create(:organization, status: "suspended")

    ids = described_class.active_organization_ids

    expect(ids).to include(active.id, other.id)
    expect(ids).not_to include(suspended.id)
    expect(ids).to all(be_a(String))
  end
end
