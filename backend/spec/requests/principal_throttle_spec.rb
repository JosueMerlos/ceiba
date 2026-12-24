require "rails_helper"

# Layer 2: a limit per signed-in person, counted after authenticating.
RSpec.describe "Límite por persona autenticada" do
  let(:headers) { { "REMOTE_ADDR" => "203.0.113.10" } }

  around do |example|
    Rack::Attack.enabled = true
    Rack::Attack.reset!
    example.run
  ensure
    Rack::Attack.reset!
    Rack::Attack.enabled = false
  end

  # Signed in with only `left` requests remaining of the window.
  def signed_in_browser(left: 3)
    user = create(:user)
    browser = open_session
    sign_in(user, browser:)
    used = RateLimiting.limit(:principal) - left
    Rack::Attack.cache.store.increment("rate-limit:principal:#{user.id}", used, expires_in: RateLimiting.period(:principal))
    browser
  end

  def statuses(browser, count) = Array.new(count) { browser.get("/api/v1/auth/session", headers:) && browser.response.status }

  it "pasado el límite responde 429 con sus cabeceras, sin afectar a otra persona de la misma IP", :aggregate_failures do
    first = signed_in_browser

    expect(statuses(first, 4)).to eq([ 200, 200, 200, 429 ])
    expect(first.response.headers).to include("RateLimit-Limit" => "2000", "RateLimit-Remaining" => "0")
    expect(first.response.parsed_body["code"]).to eq("rate_limit.exceeded")
    expect(statuses(signed_in_browser, 1)).to eq([ 200 ])
  end

  it "cuenta juntas las peticiones de dos controladores" do
    browser = signed_in_browser
    statuses(browser, 2)
    browser.get("/api/v1/me", headers:)

    expect(statuses(browser, 1)).to eq([ 429 ])
  end

  it "sin sesión no cuenta nada" do
    5.times { get "/api/v1/auth/session", headers: }

    expect(response).to have_http_status(:unauthorized)
  end

  it "con Redis caído deja pasar" do
    browser = signed_in_browser
    allow(Rack::Attack.cache.store).to receive(:increment).and_return(nil)

    expect(statuses(browser, 5)).to all(eq(200))
  end
end
