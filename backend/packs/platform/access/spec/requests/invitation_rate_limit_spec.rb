require "rails_helper"

RSpec.describe "Límite de invitaciones por persona" do
  let(:world) { build_access_world }
  let(:owner) { user_with_role("org_owner", world) }
  let(:headers) { { "REMOTE_ADDR" => "203.0.113.10" } }

  around do |example|
    Rack::Attack.enabled = true
    Rack::Attack.reset!
    example.run
  ensure
    Rack::Attack.reset!
    Rack::Attack.enabled = false
  end

  # The owner, signed in with only two invitations left in the hour.
  before do
    Rack::Attack.cache.store.increment("rate-limit:invite_user:#{owner.id}", RateLimiting.limit(:invite_user) - 2, expires_in: 1.hour)
  end

  def path(organization = world.organization) = "/api/v1/organizations/#{organization.id}/invitations"

  def invite(signed_in, email, organization: world.organization, **role)
    role = { role_key: "org_admin" } if role.empty?
    post path(organization), params: { email:, full_name: "Persona", **role }, headers: headers.merge(signed_in.csrf_headers), as: :json
    response
  end

  def invitations = with_tenant(world.organization) { Access::Invitation.count }

  it "la tercera responde 429 y no crea la invitación", :aggregate_failures do
    signed_in = sign_in(owner)
    2.times { |n| expect(invite(signed_in, "persona#{n}@ceiba.test")).to have_http_status(:created) }

    expect { invite(signed_in, "otra@ceiba.test") }.not_to change { invitations }
    expect([ response.status, response.parsed_body["code"] ]).to eq([ 429, "rate_limit.exceeded" ])
  end

  it "reenviar suma al mismo contador" do
    signed_in = sign_in(owner)
    id = invite(signed_in, "persona@ceiba.test").parsed_body.dig("data", "id")
    post "#{path}/#{id}/resend", headers: headers.merge(signed_in.csrf_headers), as: :json

    expect(invite(signed_in, "otra@ceiba.test")).to have_http_status(:too_many_requests)
  end

  it "cambiar de organización no reinicia el contador, y otra persona de la misma IP sigue", :aggregate_failures do
    other = build_access_world
    user_with_role("org_owner", other, user: owner)
    signed_in = sign_in(owner)
    2.times { |n| invite(signed_in, "persona#{n}@ceiba.test") }
    expect(invite(signed_in, "otra@ceiba.test", organization: other.organization)).to have_http_status(:too_many_requests)

    admin = user_with_role("org_admin", world)
    expect(invite(sign_in(admin), "tercera@ceiba.test", role_key: "receptionist", company_id: world.company_a.id, branch_id: world.branch_a1.id)).to have_http_status(:created)
  end
end
