module Identity
  # A right password still waiting for the second factor. Like a session, only the digest of its token is stored; it is
  # never looked up as a session, so it cannot authenticate anything.
  class PendingSignIn < ApplicationRecord
    include SingleUseToken

    TTL = 10.minutes
    self.spent_column = :consumed_at

    def self.issue!(user:, ip: nil, user_agent: nil, now: Time.current)
      super(user:, now:, ip:, user_agent: user_agent&.truncate(Session::USER_AGENT_LIMIT, omission: ""))
    end
  end
end
