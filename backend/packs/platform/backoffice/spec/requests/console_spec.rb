require "rails_helper"

# Sidekiq Web and Flipper UI, mounted outside /api for signed-in operators on the back-office host only.
RSpec.describe "Sidekiq Web y Flipper UI del back-office" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  let(:staff) { create(:platform_staff, :enrolled) }

  def admin_get(path, headers: {})
    host!(StaffAuthenticationHelpers::HOST)
    get path, headers:
  end

  def shape = [ response.status, response.body, response.headers["Set-Cookie"] ]

  def nonexistent(host = StaffAuthenticationHelpers::HOST)
    host!(host)
    get "/no-existe"
    shape
  end

  it "con sesión completa muestra Sidekiq Web" do
    sign_in_staff(staff)

    admin_get "/sidekiq"

    expect(response).to have_http_status(:ok)
    expect(response.body).to include("Sidekiq")
  end

  it "con sesión completa muestra Flipper UI" do
    sign_in_staff(staff)

    admin_get "/flipper/features"

    expect(response).to have_http_status(:ok)
    expect(response.body).to include("Flipper")
  end

  %w[/sidekiq /flipper].each do |path|
    it "#{path} no existe con una cookie que no es texto válido" do
      expected = nonexistent

      admin_get path, headers: { "Cookie" => "#{StaffAuthenticationHelpers::COOKIE}=%ff" }

      expect(shape).to eq(expected)
    end
  end

  %w[/sidekiq /sidekiq/stats /flipper /flipper/features].each do |path|
    it "#{path} no existe sin sesión, con sesión del panel ni con una pendiente", :aggregate_failures do
      expected = nonexistent
      admin_get path
      expect(shape).to eq(expected)

      sign_in
      admin_get path
      expect(shape).to eq(expected)

      start_staff_sign_in(staff)
      expected = nonexistent
      admin_get path
      expect(shape).to eq(expected)
      expect(response).to have_http_status(:not_found)
    end
  end

  it "no existe en el host del panel aunque la sesión de operador sea completa" do
    sign_in_staff(staff)
    cookie = { "Cookie" => "#{StaffAuthenticationHelpers::COOKIE}=#{cookies[StaffAuthenticationHelpers::COOKIE]}" }

    statuses = %w[/sidekiq /flipper/features].map do |path|
      host!("www.example.com")
      get path, headers: cookie
      response.status
    end

    expect(statuses).to eq([ 404, 404 ])
  end

  it "Sidekiq acepta un POST del mismo origen y rechaza uno de otro origen del mismo sitio" do
    sign_in_staff(staff)
    host!(StaffAuthenticationHelpers::HOST)

    statuses = %w[same-origin same-site].map do |site|
      post "/sidekiq/change_locale", params: { locale: "es" }, headers: { "Sec-Fetch-Site" => site, "Referer" => "#{StaffAuthenticationHelpers::ORIGIN}/sidekiq/" }
      response.status
    end

    expect(statuses).to eq([ 302, 403 ])
  end

  it "Flipper rechaza un POST sin su token" do
    sign_in_staff(staff)
    host!(StaffAuthenticationHelpers::HOST)

    post "/flipper/features", params: { value: "prueba_sin_token" }

    expect(response).to have_http_status(:forbidden)
    expect(Flipper.features.map(&:key)).not_to include("prueba_sin_token")
  end

  it "Flipper no puede enviar los flags a la nube" do
    sign_in_staff(staff)
    host!(StaffAuthenticationHelpers::HOST)

    post "/flipper/settings/cloud"

    expect(response).to have_http_status(:not_found)
    expect(a_request(:any, /flippercloud/)).not_to have_been_made
  end

  it "Sidekiq no envía perfiles a terceros" do
    sign_in_staff(staff)

    admin_get "/sidekiq/profiles/abc"

    expect(response).to have_http_status(:found)
    expect(response.location).to end_with("/sidekiq/profiles")
  end

  it "conserva la CSP de cada herramienta, en una sola cabecera y sin permitir que la enmarquen" do
    sign_in_staff(staff)

    admin_get "/sidekiq"

    policies = response.headers.to_h.select { |name, _| name.casecmp?("content-security-policy") }.values
    expect(policies.size).to eq(1)
    expect(policies.first).to include("nonce-").and end_with("; frame-ancestors 'none'")
  end

  it "el resto de la API conserva su CSP y no recibe la cookie de la sesión Rack" do
    sign_in_staff(staff)

    admin_get "/api/health"

    expect(response.headers["Content-Security-Policy"]).to eq("frame-ancestors 'none'")
    expect(response.headers["Set-Cookie"].to_s).not_to include("console")
  end
end
