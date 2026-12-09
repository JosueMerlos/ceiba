require "rails_helper"

# What the contract specs do not describe: the evidence each panel write leaves, and that a consent of another company of
# the same organization can never be read or revoked through this route.
RSpec.describe "Consentimientos del cliente: peticiones" do
  let(:world) { build_access_world }
  let(:user) { user_with_role("receptionist", world, branch: world.branch_a1) }
  let!(:signed_in) { sign_in(user) }
  let(:customer) { create_in(world.organization, :customer, company: world.company_a, email: "ana@correo.com") }
  let(:base) { "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/branches/#{world.branch_a1.id}/customers/#{customer.id}/consents" }

  def rows(id = customer.id) = with_tenant(world.organization) { Notifications::CustomerConsent.where(customer_id: id).order(:granted_at).to_a }

  it "registrar un consentimiento deja source = staff_entry y el actor en la evidencia", :aggregate_failures do
    post base, params: { purpose: "appointment_reminders", channel: "whatsapp" }, headers: signed_in.csrf_headers, as: :json

    expect(response).to have_http_status(:created)
    expect(rows.sole).to have_attributes(source: "staff_entry", channel: "whatsapp", notice_version: "draft-1", evidence: { "actor_id" => user.id })
  end

  it "registrar uno que ya está vigente responde 200 sin otra fila" do
    2.times { post base, params: { purpose: "appointment_reminders", channel: "whatsapp" }, headers: signed_in.csrf_headers, as: :json }

    expect([ response.status, rows.size ]).to eq([ 200, 1 ])
  end

  it "retirarlo lo revoca con la fuente y el actor" do
    post base, params: { purpose: "appointment_reminders", channel: "whatsapp" }, headers: signed_in.csrf_headers, as: :json
    delete "#{base}/#{response.parsed_body.dig('data', 'id')}", headers: signed_in.csrf_headers

    expect(rows.sole).to have_attributes(revoke_source: "staff_entry", revoke_evidence: { "actor_id" => user.id })
  end

  it "el historial no expone la evidencia" do
    post base, params: { purpose: "appointment_reminders", channel: "whatsapp" }, headers: signed_in.csrf_headers, as: :json
    get base

    expect(response.parsed_body["data"].sole.keys).not_to include("evidence")
  end

  it "registrar el correo de un cliente sin correo responde 422 sin fila", :aggregate_failures do
    customer.then { |record| with_tenant(world.organization) { record.update!(email: nil) } }
    post base, params: { purpose: "appointment_reminders", channel: "email" }, headers: signed_in.csrf_headers, as: :json

    expect(response).to have_http_status(:unprocessable_content)
    expect(rows).to be_empty
  end

  context "con un consentimiento de otra empresa de la misma organización" do
    let(:foreign_customer) { create_in(world.organization, :customer, company: world.company_b) }
    let(:foreign_consent) { create_in(world.organization, :customer_consent, customer: foreign_customer) }

    it "no se puede revocar desde esta ruta (404) y sigue vigente", :aggregate_failures do
      delete "#{base}/#{foreign_consent.id}", headers: signed_in.csrf_headers

      expect(response).to have_http_status(:not_found)
      expect(rows(foreign_customer.id).sole.revoked_at).to be_nil
    end

    it "el cliente de otra empresa es 404" do
      get base.sub(customer.id, foreign_customer.id)

      expect(response).to have_http_status(:not_found)
    end
  end

  it "el consentimiento de otro cliente de la misma empresa no se revoca por la ruta de este (404)" do
    other = create_in(world.organization, :customer, company: world.company_a)
    consent = create_in(world.organization, :customer_consent, customer: other)

    delete "#{base}/#{consent.id}", headers: signed_in.csrf_headers

    expect(response).to have_http_status(:not_found)
  end
end
