require "rails_helper"

RSpec.describe Customers::Lookup do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }

  around { |example| with_tenant(organization) { example.run } }

  describe ".contact_hint" do
    it "da el teléfono con solo los 4 últimos dígitos visibles y si hay correo, nunca el correo", :aggregate_failures do
      customer = create(:customer, company:, phone_e164: "+50588772210", email: "mariela@correo.com")

      hint = described_class.contact_hint(id: customer.id, company:)

      expect(hint.to_h).to eq(phone: "+505 •••• 2210", email: true)
      expect(hint.to_h.values.map(&:to_s).join).not_to include("8877", "mariela")
    end

    it "sin correo lo dice" do
      customer = create(:customer, company:, phone_e164: "+50588772210", email: nil)

      expect(described_class.contact_hint(id: customer.id, company:).email).to be(false)
    end

    it "un cliente de otra empresa, archivado o inexistente no tiene pista", :aggregate_failures do
      other = create(:customer, company: create_in(organization, :company))
      archived = create(:customer, company:, archived_at: Time.current)

      expect(described_class.contact_hint(id: other.id, company:)).to be_nil
      expect(described_class.contact_hint(id: archived.id, company:)).to be_nil
      expect(described_class.contact_hint(id: SecureRandom.uuid, company:)).to be_nil
      expect(described_class.contact_hint(id: "no-es-uuid", company:)).to be_nil
    end
  end
end
