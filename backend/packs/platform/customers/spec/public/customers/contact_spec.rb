require "rails_helper"

RSpec.describe Customers::Contact do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:sibling) { create_in(organization, :company) }

  around { |example| with_tenant(organization) { example.run } }

  it "devuelve los datos de contacto de un cliente de la empresa", :aggregate_failures do
    customer = create(:customer, company:, full_name: "Mariela Pérez", phone_e164: "+50588123456", email: "mariela@correo.com")

    contact = described_class.find(id: customer.id, company:)

    expect(contact.to_h).to eq(
      id: customer.id, company_id: company.id, full_name: "Mariela Pérez", phone_e164: "+50588123456",
      email: "mariela@correo.com", archived: false
    )
  end

  it "marca como archivado a un cliente archivado" do
    customer = create(:customer, company:)
    Customers::Archive.call(customer:)

    expect(described_class.find(id: customer.id, company:).archived).to be(true)
  end

  it "nil para un cliente de otra empresa de la misma organización" do
    customer = create(:customer, company: sibling)

    expect(described_class.find(id: customer.id, company:)).to be_nil
  end

  it "nil para un id que no existe, nulo o que no es un uuid", :aggregate_failures do
    expect(described_class.find(id: SecureRandom.uuid, company:)).to be_nil
    expect(described_class.find(id: nil, company:)).to be_nil
    expect(described_class.find(id: "no-es-uuid", company:)).to be_nil
  end
end
