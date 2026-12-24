require "rails_helper"

RSpec.describe "Invitar desde el panel" do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:owner) { user_with_role("org_owner", world) }
  let(:base) { "/api/v1/organizations/#{organization.id}/invitations" }
  let(:body) { { email: "nueva@ceiba.test", full_name: "Persona Nueva", role_key: "receptionist", branch_id: world.branch_a1.id } }

  def as(user) = sign_in(user).csrf_headers

  def invite(headers, params = body) = post(base, params:, headers:, as: :json)

  def error_code = response.parsed_body["code"]

  def stored = with_tenant(organization) { Access::Invitation.all.to_a }

  it "crea la invitación y devuelve sus datos sin el digest" do
    invite(as(owner))

    expect(response).to have_http_status(:created)
    expect(response.parsed_body["data"]).to include(
      "email" => "nueva@ceiba.test", "role_key" => "receptionist", "branch_id" => world.branch_a1.id, "status" => "pending"
    )
    expect(response.body).not_to include(stored.sole.token_digest)
  end

  it "un gerente de sucursal que invita a un gerente de empresa recibe 403" do
    manager = user_with_role("branch_manager", world, branch: world.branch_a1)

    invite(as(manager), body.merge(role_key: "company_manager", company_id: world.company_a.id, branch_id: nil))

    expect([ response.status, error_code ]).to eq([ 403, "access.forbidden" ])
    expect(stored).to be_empty
  end

  it "quien no tiene el permiso en el destino recibe 403" do
    manager = user_with_role("branch_manager", world, branch: world.branch_a2)

    invite(as(manager))

    expect(response).to have_http_status(:forbidden)
  end

  it "un destino inexistente responde 422 con el campo" do
    invite(as(owner), body.merge(branch_id: SecureRandom.uuid))

    expect(response).to have_http_status(:unprocessable_content)
    expect(response.parsed_body["errors"].pluck("field")).to eq([ "branch_id" ])
  end

  it "responde 409 con una pendiente y con quien ya tiene el rol" do
    headers = as(owner)
    invite(headers)
    invite(headers)
    expect([ response.status, error_code ]).to eq([ 409, "invitation.already_pending" ])

    member = user_with_role("receptionist", world, branch: world.branch_a1)
    invite(headers, body.merge(email: member.email))
    expect([ response.status, error_code ]).to eq([ 409, "membership.exists" ])
  end

  it "reenvía y revoca" do
    headers = as(owner)
    invite(headers)
    id = response.parsed_body.dig("data", "id")

    post "#{base}/#{id}/resend", headers:, as: :json
    expect(response).to have_http_status(:ok)

    delete "#{base}/#{id}", headers:, as: :json
    expect(response).to have_http_status(:no_content)
    post "#{base}/#{id}/resend", headers:, as: :json
    expect([ response.status, error_code ]).to eq([ 409, "invitation.not_pending" ])
  end

  it "no alcanza una invitación de otra organización" do
    other = build_access_world
    invitation, = invite!(organization: other.organization, by: user_with_role("org_owner", other), branch_id: other.branch_a1.id)

    delete "#{base}/#{invitation.id}", headers: as(owner), as: :json

    expect(response).to have_http_status(:not_found)
  end

  it "no se alcanza en modo soporte" do
    post base, params: body, headers: { Api::SupportMode::HEADER => "1" }, as: :json

    expect(response).to have_http_status(:unauthorized)
  end

  it "fuera de su alcance, reenviar y revocar responden 404 como si no existiera" do
    invitation, = invite!(organization:, by: owner, branch_id: world.branch_a1.id)
    headers = as(user_with_role("branch_manager", world, branch: world.branch_a2))

    statuses = [ -> { post "#{base}/#{invitation.id}/resend", headers:, as: :json }, -> { delete "#{base}/#{invitation.id}", headers:, as: :json } ]
      .map { _1.call && response.status }

    expect(statuses).to eq([ 404, 404 ])
  end

  it "un administrador no toca la invitación de dueño que envió un operador" do
    invitation, = invite!(organization:, by: Access::Invitations::Inviter.staff(create(:platform_staff).id), role_key: "org_owner")

    delete "#{base}/#{invitation.id}", headers: as(user_with_role("org_admin", world)), as: :json

    expect([ response.status, invitation_record(organization, invitation.id).status ]).to eq([ 403, "pending" ])
  end

end
