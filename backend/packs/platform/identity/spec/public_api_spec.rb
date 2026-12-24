require "rails_helper"

# The public API of identity is SMALL on purpose: internal models and services are private and packwerk (privacy)
# enforces it from outside.
RSpec.describe "API pública de identity" do
  let(:root) { Rails.root.join("packs/platform/identity/app/public") }
  let(:public_files) { root.glob("**/*.rb").map { |file| file.relative_path_from(root).to_s } }

  it "expone solo Authenticate, el registro estricto, CurrentSession, ProvisionUser, TOTP, 2FA de usuarios (y el de demo), códigos de respaldo, la exigencia del segundo factor, el principal y los errores" do
    expect(public_files).to contain_exactly(
      "identity/authenticate.rb", "identity/register_user.rb", "identity/email_taken.rb", "identity/current_session.rb", "identity/provision_user.rb", "identity/principal/user.rb",
      "identity/error.rb", "identity/invalid_credentials.rb", "identity/unauthenticated.rb",
      "identity/invalid_csrf_token.rb", "identity/forbidden_origin.rb", "identity/totp.rb", "identity/backup_codes.rb", "identity/user_directory.rb",
      "identity/user_two_factor.rb", "identity/totp_already_enabled.rb", "identity/password_invalid.rb",
      "identity/totp_invalid.rb", "identity/totp_not_enrolled.rb", "identity/development_two_factor.rb",
      "identity/second_factor_requirement.rb", "identity/account_locked.rb", "identity/breached_password.rb",
      "identity/password_breached.rb", "identity/reset_link_invalid.rb", "identity/reset_two_factor.rb"
    )
  end

  it "los modelos no están en app/public" do
    expect(public_files).not_to include(a_string_matching(%r{\Aidentity/(user|session)\.rb\z}))
  end
end
