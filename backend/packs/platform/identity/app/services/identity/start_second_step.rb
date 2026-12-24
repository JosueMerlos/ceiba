module Identity
  # The answer to a right password when a second factor is due: no session yet, only the right to finish.
  module StartSecondStep
    Result = Data.define(:token, :pending_session)

    def self.call(user:, ip:, user_agent:, previous_token:, now: Time.current)
      pending = PendingSignIn.transaction do
        # Whoever held this browser is out: the password of another account was just typed in it.
        Session.find_active_by_token(previous_token, now:)&.revoke!(now:)
        PendingSignIn.find_active_by_token(previous_token, now:)&.consume!(now:)
        PendingSignIn.issue!(user:, ip:, user_agent:, now:)
      end
      Result.new(token: pending.token, pending_session: PendingSession.new(pending))
    end
  end
end
