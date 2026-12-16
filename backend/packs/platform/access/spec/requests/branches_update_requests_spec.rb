require "rails_helper"

# Editing a branch beyond the contract: what an empty value means, what is left untouched and what the audit keeps.
RSpec.describe "Edición de sucursales" do
  let(:world) { build_access_world }
  let(:manager) { user_with_role("company_manager", world, company: world.company_a) }
  let!(:signed_in) { sign_in(manager) }
  let(:branch) { create_in(world.organization, :branch, company: world.company_a, address: "Frente al parque", phone_e164: "+50522701234") }
  let(:url) { "/api/v1/organizations/#{world.organization.id}/companies/#{world.company_a.id}/branches/#{branch.id}" }

  def stored = with_tenant(world.organization) { Tenancy::Directory.branches.find(branch.id) }

  def audit_events = with_tenant(world.organization) { Audit::Event.where(action: "branch.updated").to_a }

  def update_branch(body) = patch(url, params: body, headers: signed_in.csrf_headers, as: :json)

  it "con address y phone_e164 vacíos los borra", :aggregate_failures do
    update_branch(address: "", phone_e164: "")

    expect(response).to have_http_status(:ok)
    expect(stored).to have_attributes(address: nil, phone_e164: nil)
  end

  it "con null también los borra" do
    update_branch(address: nil, phone_e164: nil)

    expect(stored).to have_attributes(address: nil, phone_e164: nil)
  end

  it "solo cambia lo enviado: el nombre solo deja la dirección, el teléfono, la zona y el estado como estaban", :aggregate_failures do
    update_branch(name: "Sucursal Masaya")

    expect(stored).to have_attributes(name: "Sucursal Masaya", address: "Frente al parque", phone_e164: "+50522701234",
                                      time_zone: branch.time_zone, status: "active")
  end

  it "status y company_id en el cuerpo se ignoran" do
    update_branch(name: "Sucursal Masaya", status: "inactive", company_id: world.company_b.id)

    expect(stored).to have_attributes(status: "active", company_id: world.company_a.id)
  end

  it "audita branch.updated con el nombre y los campos cambiados, sin la dirección ni el teléfono", :aggregate_failures do
    old_name = stored.name
    update_branch(name: "Sucursal Masaya", address: "Otra dirección", phone_e164: "+50588887777")

    event = audit_events.sole
    expect(event.auditable_id).to eq(branch.id)
    expect(event.before).to eq("name" => old_name)
    expect(event.after).to eq("name" => "Sucursal Masaya")
    expect(event.metadata).to eq("changed" => %w[name address phone_e164])
    expect([ event.before, event.after, event.metadata ].to_json).not_to include("Otra dirección", "88887777", "Frente al parque", "22701234")
  end

  it "una edición que no cambia nada responde 200 y no deja auditoría", :aggregate_failures do
    update_branch(name: stored.name, address: "Frente al parque")

    expect(response).to have_http_status(:ok)
    expect(audit_events).to be_empty
  end

  it "una edición rechazada no deja auditoría" do
    update_branch(phone_e164: "2270 1234")

    expect(audit_events).to be_empty
  end
end
