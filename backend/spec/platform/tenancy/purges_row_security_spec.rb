require "rails_helper"

# The purges run with no organization in context. With row security enforced, a purge that does not declare one deletes
# nothing and reports success, so each must read more than zero rows here.
RSpec.describe "Purgas con seguridad por filas activa" do # rubocop:disable RSpec/DescribeClass
  include TenancyHelpers

  self.use_transactional_tests = false

  let(:organization) { create(:organization) }
  let(:suspended) { create(:organization, status: "suspended") }
  let(:organizations) { [ organization, suspended ] }

  around do |example|
    with_row_security(:outbox_events, :processed_events, :idempotency_keys, :import_batches, :import_rows) { example.run }
  ensure
    purge_organizations(organizations)
  end

  before do
    organizations.each { |org| expect(current_setting).to be_blank, "#{org.id} left a tenant behind" }
  end

  def current_setting = ApplicationRecord.connection.select_value("SELECT current_setting('#{Tenancy::SETTING}', true)")

  it "borra los eventos publicados y las marcas de procesados antiguos de todas las organizaciones" do
    organizations.each do |org|
      create_in(org, :outbox_event, published_at: 40.days.ago)
      create_in(org, :processed_event, processed_at: 40.days.ago)
    end

    expect([ Events::Purge.outbox, Events::Purge.processed ]).to eq([ 2, 2 ])
  end

  it "borra las claves de idempotencia vencidas de todas las organizaciones" do
    organizations.each { |org| create_in(org, :idempotency_key, key: "vencida", expires_at: 1.minute.ago) }

    expect(Idempotency::Purge.expired).to eq(2)
  end

  it "lista los lotes de importación vencidos de todas las organizaciones" do
    batches = organizations.map do |org|
      with_tenant(org) { [ org.id, create(:import_batch, branch: create(:branch), expires_at: 1.minute.ago).id ] }
    end

    expect(Imports::Purge.due.to_a).to match_array(batches)
  end
end
