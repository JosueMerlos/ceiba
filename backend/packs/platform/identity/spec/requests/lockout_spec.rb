require "rails_helper"

RSpec.describe "Bloqueo progresivo del login" do
  include ActiveSupport::Testing::TimeHelpers

  let(:password) { "contraseña-segura-1" }
  let!(:user) { create(:user, email: "ana@ceiba.test", password:) }

  after { travel_back }

  def login(email: user.email, pass: password, ip: "203.0.113.9")
    post "/api/v1/auth/login", params: { email:, password: pass }, as: :json, headers: { "REMOTE_ADDR" => ip }
    response
  end

  def fail_times(count, email: user.email)
    count.times { login(email:, pass: "intento-equivocado-9") }
  end

  def locked? = response.status == 429 && response.parsed_body["code"] == "auth.locked"

  def wait = response.headers["Retry-After"].to_i

  it "tras 5 fallos ni la contraseña correcta desde otra dirección entra, y pasado el minuto sí", :aggregate_failures do
    fail_times(5)
    expect(response).to have_http_status(:unauthorized)

    login(ip: "198.51.100.7")
    expect(locked?).to be(true)
    expect(wait).to be_between(1, 60)

    travel 61.seconds
    expect(login).to have_http_status(:ok)
  end

  it "escala a 5 y a 15 minutos, y 15 es el tope", :aggregate_failures do
    waits = [ 60, 300, 900, 900 ].map do |seconds|
      fail_times(5)
      login
      measured = wait
      travel seconds.seconds + 1.second
      measured
    end

    expect(waits[0]).to be_between(55, 60)
    expect(waits[1]).to be_between(295, 300)
    expect(waits[2]).to be_between(895, 900)
    expect(waits[3]).to be_between(895, 900)
  end

  it "insistir durante el bloqueo no lo alarga" do
    fail_times(5)
    travel 30.seconds
    fail_times(100)

    travel 31.seconds

    expect(login).to have_http_status(:ok)
  end

  it "un acceso correcto borra la cuenta de fallos" do
    fail_times(4)
    login
    fail_times(4)

    expect(login).to have_http_status(:ok)
  end

  it "24 horas sin fallos también la borran" do
    fail_times(4)
    travel 24.hours + 1.second
    fail_times(1)

    expect(login).to have_http_status(:ok)
  end

  it "responde igual con o sin cuenta, con el mismo trabajo de contraseña", :aggregate_failures do
    answers = [ user.email, "nadie@ceiba.test" ].map do |email|
      fail_times(5, email:)
      hashes = 0
      allow(BCrypt::Engine).to receive(:hash_secret).and_wrap_original { |original, *args| hashes += 1; original.call(*args) }
      login(email:)
      [ response.status, response.parsed_body.except("request_id"), wait.positive?, hashes ]
    end

    expect(answers.first).to eq(answers.last)
    expect(answers.first.first).to eq(429)
  end

  it "el correo se compara como en el login: mayúsculas y espacios no esquivan el bloqueo" do
    fail_times(5)

    login(email: "  ANA@ceiba.test ")

    expect(locked?).to be(true)
  end

  it "queda auditado con un seudónimo, sin el correo", :aggregate_failures do
    fail_times(5)
    login

    event = Audit::AuthEvent.find_by!(action: "auth.locked")
    expect(event.metadata).to eq("email_digest" => Audit.pseudonymize(user.email))
    expect(event.attributes.to_s).not_to include(user.email)
  end
end
