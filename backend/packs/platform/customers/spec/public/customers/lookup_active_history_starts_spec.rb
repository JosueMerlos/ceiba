require "rails_helper"

RSpec.describe Customers::Lookup, ".active_history_starts" do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }

  around { |example| with_tenant(organization) { example.run } }

  it "da, de los clientes activos pedidos, desde cuándo vale su historial (nil si nunca se restauró)", :aggregate_failures do
    plain = create(:customer, company:)
    restored = create(:customer, company:, restored_at: Time.utc(2026, 12, 1))
    archived = create(:customer, company:, archived_at: Time.utc(2026, 12, 2))

    starts = described_class.active_history_starts(ids: [ plain.id, restored.id, archived.id ], company:)

    expect(starts).to eq(plain.id => nil, restored.id => Time.utc(2026, 12, 1))
  end

  it "ignora los de otra empresa y no consulta con una lista vacía", :aggregate_failures do
    foreign = create(:customer, company: create(:company))

    expect(described_class.active_history_starts(ids: [ foreign.id ], company:)).to eq({})
    expect(described_class.active_history_starts(ids: [], company:)).to eq({})
  end
end
