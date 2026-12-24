module Identity
  # For whoever lost both the phone and the backup codes, once support has verified who they are. The secret is replaced,
  # not just switched off: with the old one, whoever holds the lost phone and the password could turn it back on.
  module ResetTwoFactor
    def self.call(email:, operator:, reason:)
      raise ArgumentError, "Falta el operador o el motivo" if operator.blank? || reason.blank?

      user = User.find_by!(email:)
      # The same lock as a sign-in, so none can start in the middle of this.
      User.transaction do
        user.lock!
        UserTotpCredential.lock.find_by(user_id: user.id)&.update!(secret: Totp.generate_secret, enabled_at: nil, last_step: nil)
        UserBackupCode.where(user_id: user.id, used_at: nil).update_all(used_at: Time.current)
        Session.revoke_all_for(user)
        PendingSignIn.consume_all_for(user)
        Audit.record_auth(action: "auth.two_factor_reset", user_id: user.id, metadata: { "operator" => operator, "reason" => reason })
      end
    end
  end
end
