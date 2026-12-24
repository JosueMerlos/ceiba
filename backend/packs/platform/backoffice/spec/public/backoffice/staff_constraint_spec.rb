require "rails_helper"

RSpec.describe Backoffice::StaffConstraint do
  include ActiveSupport::Testing::TimeHelpers

  before { travel_to(Time.utc(2026, 1, 15, 12)) }

  let(:staff) { create(:platform_staff, :enrolled) }
  let!(:session) { Backoffice::Session.issue_full!(staff:) }

  def request(path: "/sidekiq", mode: "navigate", token: session.token)
    env = Rack::MockRequest.env_for(path, "HTTP_COOKIE" => "ceiba_platform_session=#{token}")
    env["HTTP_SEC_FETCH_MODE"] = mode if mode
    ActionDispatch::Request.new(env)
  end

  def last_seen = session.reload.last_seen_at

  it "solo deja pasar una sesión completa" do
    pending = Backoffice::Session.issue_pending!(staff:)

    expect(described_class.matches?(request)).to be(true)
    expect([ pending.token, "otro", "" ].map { described_class.matches?(request(token: _1)) }).to all(be(false))
  end

  it "una navegación renueva la actividad" do
    travel 20.minutes

    described_class.matches?(request)

    expect(last_seen).to eq(Time.current)
  end

  it "el sondeo y la recarga de métricas no mantienen viva la sesión" do
    travel 20.minutes

    [ request(mode: "cors"), request(mode: nil), request(path: "/sidekiq/metrics"), request(path: "/sidekiq/metrics/Job") ].each do |polling|
      expect(described_class.matches?(polling)).to be(true)
    end

    expect(last_seen).to eq(Time.utc(2026, 1, 15, 12))
  end
end
