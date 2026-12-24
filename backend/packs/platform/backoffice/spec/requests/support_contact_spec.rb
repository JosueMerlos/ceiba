require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers -- every example needs the operator, the organization and the support session.

# «Mostrar»: the only way an operator sees a customer's phone or email, and it is on record.
RSpec.describe "Revelar un contacto en soporte" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }
  let!(:csrf) { sign_in_staff(staff) }
  let(:setup) { new_support_organization }
  let(:organization) { setup[:organization] }
  let!(:customer) { create_in(organization, :customer, company: setup[:company], phone_e164: "+50588772210", email: "mariela@correo.com") }
  let(:support) { enter_support(self, csrf, organization.id) }

  def reveal(fields: [ "phone_e164" ], id: customer.id, csrf: true)
    support.browser.post "/api/v1/support/customers/#{id}/contact", params: { fields: }, headers: support.headers(csrf:), as: :json
  end

  it "devuelve solo lo pedido y audita el campo sin el valor", :aggregate_failures do
    reveal

    expect(support.browser.response).to have_http_status(:ok)
    expect(support.browser.response.parsed_body["data"]).to eq("phone_e164" => "+50588772210")
    event = platform_audit("support.pii_revealed").sole
    expect(event["metadata"]).to eq("customer_id" => customer.id, "fields" => [ "phone_e164" ])
    expect(event.to_s).not_to include("88772210")
  end

  [ [], [ "notes" ], "phone_e164" ].each do |fields|
    it "con fields #{fields.inspect} responde 422 sin evento", :aggregate_failures do
      reveal(fields:)

      expect(support.browser.response.status).to be_in([ 400, 422 ])
      expect(platform_audit("support.pii_revealed")).to be_empty
    end
  end

  it "el cliente de otra organización es un 404" do
    other = new_support_organization
    foreign = create_in(other[:organization], :customer, company: other[:company])

    reveal(id: foreign.id)

    expect(support.browser.response).to have_http_status(:not_found)
  end

  it "sin CSRF responde 403 sin evento", :aggregate_failures do
    reveal(csrf: false)

    expect(support.browser.response).to have_http_status(:forbidden)
    expect(platform_audit("support.pii_revealed")).to be_empty
  end

  it "si falla la auditoría, el valor no sale", :aggregate_failures do
    support
    allow(Audit).to receive(:record_platform).and_raise(ActiveRecord::StatementInvalid, "audit down")

    reveal

    expect(support.browser.response).to have_http_status(:internal_server_error)
    expect(support.browser.response.body).not_to include("88772210")
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
