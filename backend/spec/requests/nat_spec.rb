require "rails_helper"

# A whole clinic behind one address: with the production limits, its normal work is never refused.
RSpec.describe "Límites con un equipo detrás de una sola IP" do
  include ActiveSupport::Testing::TimeHelpers

  let(:headers) { { "REMOTE_ADDR" => "203.0.113.10" } }
  let(:users) { Array.new(6) { create(:user) } }

  around do |example|
    Rack::Attack.enabled = true
    Rack::Attack.reset!
    travel_to(Time.utc(2026, 11, 9, 12, 0, 1)) { example.run }
  ensure
    Rack::Attack.reset!
    Rack::Attack.enabled = false
  end

  it "6 personas inician sesión y hacen 60 peticiones cada una en 5 minutos sin un 429" do
    statuses = users.flat_map do |user|
      browser = open_session
      browser.post "/api/v1/auth/login", params: { email: user.email, password: AuthenticationHelpers::DEFAULT_PASSWORD }, headers:, as: :json
      [ browser.response.status ] + Array.new(60) { browser.get("/api/v1/auth/session", headers:) && browser.response.status }
    end

    expect(statuses.tally).to eq(200 => 366)
  end
end
