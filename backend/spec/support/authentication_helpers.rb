# Helpers for request specs with a session. Login is the REAL one, over HTTP: the specs exercise the same path the
# browser follows (cookie + CSRF token), not a shortcut that skips authentication.
module AuthenticationHelpers
  DEFAULT_PASSWORD = "contraseña-segura-1".freeze

  # What a browser keeps after logging in: the cookie (in its jar) and the CSRF token the API returns.
  SignedIn = Data.define(:user, :csrf_token, :session_token) do
    def csrf_headers = { "X-CSRF-Token" => csrf_token }
  end

  # `browser:` is an integration session (self, or `open_session` to simulate ANOTHER browser with its own jar).
  def sign_in(user = nil, password: DEFAULT_PASSWORD, browser: self)
    user ||= create(:user, password:)
    browser.post "/api/v1/auth/login", params: { email: user.email, password: }, as: :json
    complete_second_step(user, browser) if browser.response.status == 202
    raise "sign_in falló: #{browser.response.status} #{browser.response.body}" unless browser.response.status == 200

    SignedIn.new(user:, csrf_token: browser.response.parsed_body.dig("data", "csrf_token"), session_token: browser.cookies[Api::SessionCookie.name])
  end

  # Goes through the second step the way a browser does: turning it on, or with a backup code of the account.
  def complete_second_step(user, browser)
    data = browser.response.parsed_body.fetch("data")
    headers = { "X-CSRF-Token" => data.fetch("csrf_token") }
    if data.fetch("step") == "enroll"
      browser.post "/api/v1/auth/second-factor/enrollment", headers:, as: :json
      code = ROTP::TOTP.new(browser.response.parsed_body.dig("data", "secret_key")).now
      browser.post "/api/v1/auth/second-factor/enrollment/confirmation", params: { totp_code: code }, headers:, as: :json
    else
      browser.post "/api/v1/auth/second-factor", params: { backup_code: fresh_backup_code(user) }, headers:, as: :json
    end
  end

  def fresh_backup_code(user)
    code = Identity::BackupCodes.generate.first
    ApplicationRecord.connection.exec_insert(
      "INSERT INTO user_backup_codes (user_id, code_digest, created_at, updated_at) VALUES ($1, $2, now(), now())",
      "sign_in", [ user.id, Identity::BackupCodes.digest(code) ]
    )
    code
  end
end

RSpec.configure { |config| config.include AuthenticationHelpers, type: :request }
