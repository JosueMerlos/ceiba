require "rails_helper"

RSpec.describe "Límite de reportes por persona" do
  let(:world) { build_access_world }
  let(:owner) { user_with_role("org_owner", world) }

  around do |example|
    Rack::Attack.enabled = true
    Rack::Attack.reset!
    example.run
  ensure
    Rack::Attack.reset!
    Rack::Attack.enabled = false
  end

  before do
    with_tenant(world.organization) { Modules::Enable.call(company: world.company_a, key: "appointments") }
  end

  # The person has `left` requests in the current window.
  def with_budget(left)
    Rack::Attack.cache.store.increment("rate-limit:reports:#{owner.id}", RateLimiting.limit(:reports) - left, expires_in: 1.minute)
  end

  def ask(signed_in, organization: world.organization, company: world.company_a, branch: nil)
    base = "/api/v1/organizations/#{organization.id}/companies/#{company.id}/appointments"
    get(branch ? "#{base}/branches/#{branch.id}/summary" : "#{base}/summary",
        headers: { "REMOTE_ADDR" => "203.0.113.10" }.merge(signed_in.csrf_headers))
    response
  end

  it "la petición 31 responde 429", :aggregate_failures do
    signed_in = sign_in(owner)

    30.times { expect(ask(signed_in)).to have_http_status(:ok) }

    expect([ ask(signed_in).status, response.parsed_body["code"] ]).to eq([ 429, "rate_limit.exceeded" ])
  end

  it "las dos rutas y todas las organizaciones comparten contador", :aggregate_failures do
    other = build_access_world
    with_tenant(other.organization) { Modules::Enable.call(company: other.company_a, key: "appointments") }
    user_with_role("org_owner", other, user: owner)
    with_budget(2)
    signed_in = sign_in(owner)
    expect(ask(signed_in)).to have_http_status(:ok)
    expect(ask(signed_in, branch: world.branch_a1)).to have_http_status(:ok)

    expect(ask(signed_in, organization: other.organization, company: other.company_a)).to have_http_status(:too_many_requests)
  end

  it "otra persona de la misma IP sigue pasando" do
    with_budget(0)
    expect(ask(sign_in(owner))).to have_http_status(:too_many_requests)

    expect(ask(sign_in(user_with_role("org_admin", world)))).to have_http_status(:ok)
  end
end
