require "rails_helper"

# An operator created from the console must enroll the second factor before seeing anything.
RSpec.describe "Primer ingreso de un operador nuevo" do
  before { travel_to(Time.utc(2026, 1, 15, 12, 0, 10)) }

  def tools_status
    get "/sidekiq"
    response.status
  end

  it "solo entra después de activar el 2FA" do
    Backoffice::CreateStaff.call(email: "nueva@ceiba.test", full_name: "Nueva", password: StaffAuthenticationHelpers::PASSWORD)
    staff_post("login", { email: "nueva@ceiba.test", password: StaffAuthenticationHelpers::PASSWORD })
    csrf = response.parsed_body.dig("data", "csrf_token")
    expect(response.parsed_body.dig("data", "step")).to eq("enroll")
    expect(tools_status).to eq(404)

    staff_post("mfa/enrollment", csrf:)
    secret = response.parsed_body.dig("data", "secret_key")
    staff_post("mfa/enrollment/confirmation", { totp_code: ROTP::TOTP.new(secret).at(Time.current) }, csrf:)

    expect(tools_status).to eq(200)
  end
end
