# Helpers for request specs of the back-office. Sign-in is the real one, over HTTP, on the back-office host.
module StaffAuthenticationHelpers
  include ActiveSupport::Testing::TimeHelpers

  HOST = "admin.example.com".freeze
  ORIGIN = "http://admin.example.com".freeze
  PASSWORD = "una-clave-bien-larga".freeze
  COOKIE = "ceiba_platform_session".freeze

  def staff_headers(csrf_token = nil) = { "Origin" => ORIGIN, "X-CSRF-Token" => csrf_token }.compact

  def staff_post(path, params = nil, csrf: nil, browser: self)
    browser.host!(HOST)
    browser.post "/api/v1/platform/auth/#{path}", params:, headers: staff_headers(csrf), as: :json
  end

  def totp_code(staff, at: Time.current) = ROTP::TOTP.new(staff.totp_secret).at(at)

  # Password step only: the browser ends up with a pending session. Returns its CSRF token.
  def start_staff_sign_in(staff, browser: self)
    staff_post("login", { email: staff.email, password: PASSWORD }, browser:)
    raise "login de staff falló: #{browser.response.status} #{browser.response.body}" unless browser.response.status == 200

    browser.response.parsed_body.dig("data", "csrf_token")
  end

  # Both steps, for an enrolled operator. Returns the full session's CSRF token.
  def sign_in_staff(staff, browser: self)
    csrf = start_staff_sign_in(staff, browser:)
    staff_post("mfa", { totp_code: totp_code(staff) }, csrf:, browser:)
    raise "MFA de staff falló: #{browser.response.status} #{browser.response.body}" unless browser.response.status == 200

    browser.response.parsed_body.dig("data", "csrf_token")
  end
end

RSpec.configure { |config| config.include StaffAuthenticationHelpers, type: :request }
