require "rails_helper"

RSpec.describe Tenancy::BusinessTimeZone do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company, created_at: 3.days.ago) }

  def branch(of, time_zone, created_at) = create_in(organization, :branch, company: of, time_zone:, created_at:)

  def for_company = with_tenant(organization) { described_class.for_company(company.id) }

  def for_organization(of = organization) = with_tenant(of) { described_class.for_organization }

  it "da la zona de la sucursal más antigua de la empresa" do
    branch(company, "Europe/Madrid", 1.day.ago)
    branch(company, "America/Managua", 2.days.ago)

    expect(for_company).to eq("America/Managua")
  end

  it "sin sucursales es UTC" do
    expect([ for_company, for_organization ]).to eq(%w[UTC UTC])
  end

  it "con dos empresas usa la más antigua, y cada organización da la suya", :aggregate_failures do
    newer = create_in(organization, :company, created_at: 1.day.ago)
    branch(newer, "Europe/Madrid", 5.days.ago)
    branch(company, "America/Managua", 1.day.ago)
    other = create(:organization)
    create_in(other, :branch, company: create_in(other, :company), time_zone: "Asia/Tokyo")

    expect(for_organization).to eq("America/Managua")
    expect(for_organization(other)).to eq("Asia/Tokyo")
  end
end
