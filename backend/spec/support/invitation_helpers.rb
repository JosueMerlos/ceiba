# Invitations for specs: created through the service and given a known secret, as a delivery would.
module InvitationHelpers
  def invite!(organization:, by:, email: "nueva@ceiba.test", role_key: "receptionist", company_id: nil, branch_id: nil, full_name: "Persona Nueva")
    inviter = by.is_a?(Access::Invitations::Inviter) ? by : Access::Invitations::Inviter.user(by.id)
    with_tenant(organization) do
      invitation = if inviter.staff?
        Access::Invitations::Issue.call(inviter:, email:, full_name:, destination: Access::Invitations::Destination.resolve(role_key, company_id:, branch_id:))
      else
        Access::Invitations::Invite.call(inviter:, email:, full_name:, role_key:, company_id:, branch_id:)
      end
      token = "#{organization.id}.#{secret = SecureRandom.urlsafe_base64(32)}"
      invitation.update_columns(token_digest: Access::Invitation.digest(secret))
      [ invitation, token ]
    end
  end

  # Confirms with the previous step, so the current code is still unspent for what the spec does next.
  # Whatever signing in may have turned on is dropped first: the caller needs to know the secret.
  def enable_two_factor(user)
    ApplicationRecord.connection.delete(ApplicationRecord.sanitize_sql([ "DELETE FROM user_totp_credentials WHERE user_id = ?", user.id ]))
    secret = Identity::UserTwoFactor.start(user_id: user.id, account: user.email).secret_key
    Identity::UserTwoFactor.confirm(user_id: user.id, code: ROTP::TOTP.new(secret).at(Time.current - 30))
    secret
  end

  def invitation_record(organization, id) = with_tenant(organization) { Access::Invitation.find(id) }
end

RSpec.configure { |config| config.include InvitationHelpers }
