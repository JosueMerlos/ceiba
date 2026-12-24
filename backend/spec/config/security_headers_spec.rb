require "rails_helper"
require Rails.root.join("config/middleware/security_headers").to_s

RSpec.describe SecurityHeaders do
  let(:app) { ->(_env) { [ 200, { "X-Frame-Options" => "SAMEORIGIN" }, [ "ok" ] ] } }

  it "con hsts activo añade Strict-Transport-Security con preload" do
    _status, headers, = described_class.new(app, hsts: true).call(Rack::MockRequest.env_for("/api/health"))

    expect(headers["Strict-Transport-Security"]).to eq("max-age=63072000; includeSubDomains; preload")
  end

  it "pisa una cabecera más laxa que ponga la aplicación (X-Frame-Options)" do
    _status, headers, = described_class.new(app, hsts: false).call(Rack::MockRequest.env_for("/api/health"))

    expect(headers["X-Frame-Options"]).to eq("DENY")
  end

  # Sidekiq Web and Flipper UI send their own policy, with nonces.
  it "en /sidekiq y /flipper conserva la CSP de la herramienta y le añade frame-ancestors, en una sola cabecera" do
    tool = ->(_env) { [ 200, { "content-security-policy" => "default-src 'self';" }, [ "ok" ] ] }

    %w[/sidekiq /flipper/features].each do |path|
      _status, headers, = described_class.new(tool, hsts: false).call(Rack::MockRequest.env_for(path))

      expect(headers.select { |name, _| name.casecmp?("content-security-policy") }.values).to eq([ "default-src 'self'; frame-ancestors 'none'" ])
    end
  end

  it "fuera de esas rutas pisa la CSP de la aplicación" do
    lax = ->(_env) { [ 200, { "Content-Security-Policy" => "default-src *" }, [ "ok" ] ] }

    _status, headers, = described_class.new(lax, hsts: false).call(Rack::MockRequest.env_for("/sidekiqx"))

    expect(headers["Content-Security-Policy"]).to eq("frame-ancestors 'none'")
  end
end
