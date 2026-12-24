require "rails_helper"

RSpec.describe "Restablecer la contraseña" do
  include ActiveSupport::Testing::TimeHelpers

  let(:password) { "contraseña-segura-1" }
  let(:new_password) { "otra-contraseña-larga" }
  let!(:user) { create(:user, email: "ana@ceiba.test", full_name: "Ana Pérez", password:) }

  before { ActionMailer::Base.deliveries.clear }
  after { travel_back }

  def request_link(email = user.email)
    post "/api/v1/auth/password-resets", params: { email: }, as: :json
    response
  end

  def deliver_queued = Identity::PasswordResetJob.drain

  def mailed_token
    request_link
    deliver_queued
    ActionMailer::Base.deliveries.last.text_part.body.decoded[%r{/restablecer#([\w-]+)}, 1]
  end

  def reset(token, to: new_password, browser: self)
    browser.post "/api/v1/auth/password-resets/confirmation", params: { token:, password: to }, as: :json
    browser.response
  end

  def error_code = response.parsed_body["code"]

  def login(pass)
    post "/api/v1/auth/login", params: { email: user.email, password: pass }, as: :json
    response
  end

  it "responde y encola igual haya cuenta o no", :aggregate_failures do
    answers = [ user.email, "nadie@ceiba.test" ].map do |email|
      before = Identity::PasswordResetJob.jobs.size
      request_link(email)
      [ response.status, response.body, Identity::PasswordResetJob.jobs.size - before ]
    end

    expect(answers.first).to eq(answers.last)
    expect(answers.first).to eq([ 202, "", 1 ])
  end

  it "envía el correo con un enlace a la pantalla de restablecer, y sin cuenta no envía nada", :aggregate_failures do
    request_link("nadie@ceiba.test")
    deliver_queued
    expect(ActionMailer::Base.deliveries).to be_empty

    token = mailed_token
    mail = ActionMailer::Base.deliveries.last
    expect(mail.to).to eq([ user.email ])
    expect(mail.subject).to eq("Restablezca su contraseña de Ceiba")
    expect(mail.text_part.body.decoded).to include("Hola, Ana.", "1 hora", "¿No fue usted?")
    expect(mail.html_part.body.decoded).to include("Crear la contraseña", "/restablecer##{token}")
  end

  it "del token solo se guarda la huella" do
    token = mailed_token

    stored = ApplicationRecord.connection.select_rows("SELECT * FROM password_resets").to_s

    expect(stored).not_to include(token)
  end

  it "cambia la contraseña sin abrir sesión", :aggregate_failures do
    token = mailed_token

    reset(token)

    expect(response).to have_http_status(:no_content)
    expect(Array(response.headers["Set-Cookie"]).join).not_to include(Api::SessionCookie.name)
    expect(Identity::Session.where(user_id: user.id, revoked_at: nil)).to be_empty
    expect(login(new_password)).to have_http_status(:ok)
    expect(Audit::AuthEvent.where(action: "auth.password_reset", user_id: user.id).count).to eq(1)
  end

  it "cierra las sesiones abiertas y los ingresos a medias" do
    browser = open_session
    sign_in(user, password:, browser:)
    pending = Identity::PendingSignIn.issue!(user:)

    reset(mailed_token)

    browser.get "/api/v1/auth/session"
    expect(browser.response).to have_http_status(:unauthorized)
    expect(Identity::PendingSignIn.find_active_by_token(pending.token)).to be_nil
  end

  it "el enlace sirve una sola vez, y los demás pedidos antes dejan de servir", :aggregate_failures do
    first = mailed_token
    second = mailed_token

    expect(reset(second)).to have_http_status(:no_content)
    [ second, first ].each do |used|
      reset(used, to: "una-tercera-contraseña")
      expect(response).to have_http_status(:unprocessable_content)
      expect(error_code).to eq("auth.reset_link_invalid")
    end
  end

  it "a los 61 minutos ya no sirve" do
    token = mailed_token
    travel 61.minutes

    reset(token)

    expect(error_code).to eq("auth.reset_link_invalid")
  end

  it "una contraseña corta responde en su campo y no gasta el enlace", :aggregate_failures do
    token = mailed_token

    reset(token, to: "corta")
    expect(response).to have_http_status(:unprocessable_content)
    expect(response.parsed_body["errors"]).to include(include("field" => "password"))

    expect(reset(token)).to have_http_status(:no_content)
  end

  it "una contraseña filtrada no gasta el enlace", :aggregate_failures do
    token = mailed_token
    sha1 = Digest::SHA1.hexdigest("password123456").upcase
    stub_request(:get, "https://api.pwnedpasswords.com/range/#{sha1[0, 5]}").to_return(body: "#{sha1[5..]}:9\r\n")

    reset(token, to: "password123456")
    expect(error_code).to eq("auth.password_breached")

    expect(reset(token)).to have_http_status(:no_content)
  end

  it "quita el bloqueo y da 10 minutos en los que un atacante no puede volver a bloquear", :aggregate_failures do
    5.times { login("intento-equivocado-9") }
    expect(login(password).parsed_body["code"]).to eq("auth.locked")

    reset(mailed_token)
    5.times { login("intento-equivocado-9") }

    expect(login(new_password)).to have_http_status(:ok)
  end

  it "desde la cuarta petición en una hora responde igual y no envía otro correo", :aggregate_failures do
    4.times do
      request_link
      expect(response).to have_http_status(:accepted)
    end
    deliver_queued

    expect(ActionMailer::Base.deliveries.size).to eq(3)
  end

  it "ni el token ni el correo llegan al log ni a los argumentos del trabajo", :aggregate_failures do
    log = StringIO.new
    Rails.logger.broadcast_to(sink = ActiveSupport::Logger.new(log, level: :debug))
    mailer_logger = ActionMailer::Base.logger
    ActionMailer::Base.logger = sink

    request_link
    arguments = Identity::PasswordResetJob.jobs.last["args"]
    deliver_queued
    token = ActionMailer::Base.deliveries.last.text_part.body.decoded[%r{/restablecer#([\w-]+)}, 1]
    reset(token)

    expect(arguments).to eq([ user.id ])
    expect(log.string).not_to include(token, user.email, new_password)
  ensure
    ActionMailer::Base.logger = mailer_logger
    Rails.logger.stop_broadcasting_to(sink)
  end

  it "envía el correo fuera de toda transacción, y si falla el enlace no queda", :aggregate_failures do
    outside = Identity::PasswordReset.connection.open_transactions
    during = nil
    mail = instance_double(ActionMailer::MessageDelivery)
    allow(mail).to receive(:deliver_now) do
      during = Identity::PasswordReset.connection.open_transactions
      raise Net::OpenTimeout
    end
    allow(Identity::PasswordResetMailer).to receive(:reset).and_return(mail)
    request_link

    expect { deliver_queued }.to raise_error(Net::OpenTimeout)
    expect(during).to eq(outside)
    expect(Identity::PasswordReset.where(user_id: user.id)).to be_empty
  end

  it "un tipo o un byte que no es texto válido responde 400, no 500", :aggregate_failures do
    post "/api/v1/auth/password-resets", params: { email: "ana\u0000@ceiba.test" }, as: :json
    expect(response).to have_http_status(:bad_request)

    post "/api/v1/auth/password-resets/confirmation", params: { token: "x", password: 12_345_678_901 }, as: :json
    expect(response).to have_http_status(:bad_request)
  end

  describe "consultar el enlace" do
    def lookup(token)
      post "/api/v1/auth/password-resets/lookup", params: { token: }, as: :json
      response
    end

    it "dice para qué cuenta es sin gastar el enlace", :aggregate_failures do
      token = mailed_token

      expect(lookup(token).status).to eq(200)
      expect(response.parsed_body).to eq("data" => { "email" => user.email })
      expect(reset(token).status).to eq(204)
    end

    it "no dice nada de un enlace usado, vencido o inventado", :aggregate_failures do
      used = mailed_token
      reset(used)
      expired = mailed_token
      travel 61.minutes

      [ used, expired, "inventado" ].each do |token|
        expect(lookup(token).status).to eq(422)
        expect(error_code).to eq("auth.reset_link_invalid")
        expect(response.body).not_to include(user.email)
      end
    end
  end
end
