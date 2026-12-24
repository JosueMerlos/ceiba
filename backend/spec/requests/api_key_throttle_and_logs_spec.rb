require "rails_helper"

# What a key spends and what it leaves behind: its own counter, and never its token in a log line.
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe "Claves de API: límite propio y logs" do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:key) { issue_api_key(organization) }
  let(:other) { issue_api_key(organization) }
  let(:path) { "/api/v1/organizations/#{organization.id}/companies/#{world.company_a.id}/appointments/services" }
  let(:output) { StringIO.new }

  before { with_tenant(organization) { Modules::Enable.call(company: world.company_a, key: "appointments") } }

  around do |example|
    previous = Lograge.logger
    Lograge.logger = ActiveSupport::Logger.new(output).tap { it.formatter = Observability::JsonLogFormatter.new }
    Rack::Attack.enabled = true
    Rack::Attack.reset!
    example.run
  ensure
    Lograge.logger = previous
    Rack::Attack.reset!
    Rack::Attack.enabled = false
  end

  def used(rule, id, left:)
    Rack::Attack.cache.store.increment("rate-limit:#{rule}:#{id}", RateLimiting.limit(rule) - left, expires_in: RateLimiting.period(rule))
  end

  def call(one = key) = get(path, headers: one.headers.merge("REMOTE_ADDR" => "203.0.113.20")) && response.status

  it "tiene 120 por minuto" do
    expect([ RateLimiting.limit(:api_key), RateLimiting.period(:api_key) ]).to eq([ 120, 60 ])
  end

  it "pasado el límite responde 429 con sus cabeceras, sin afectar a la otra clave" do
    used(:api_key, key.id, left: 1)

    expect([ call, call ]).to eq([ 200, 429 ])
    expect(response.headers).to include("RateLimit-Limit" => "120", "RateLimit-Remaining" => "0")
    expect(call(other)).to eq(200)
  end

  it "no suma en el contador de las personas" do
    used(:principal, key.id, left: 0)

    expect(call).to eq(200)
  end

  it "con Redis caído deja pasar" do
    allow(Rack::Attack.cache.store).to receive(:increment).and_return(nil)

    expect([ call, call ]).to eq([ 200, 200 ])
  end

  it "ni la petición ni la creación dejan el token en el log" do
    call
    Rack::Attack.enabled = false
    session = sign_in(user_with_role("org_owner", world))
    post "/api/v1/organizations/#{organization.id}/api_keys", params: { name: "x", scopes: [ "read:appointments" ] }, headers: session.csrf_headers, as: :json

    expect(response).to have_http_status(:created)
    expect(output.string).not_to include(key.token, response.parsed_body.dig("data", "token"))
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
