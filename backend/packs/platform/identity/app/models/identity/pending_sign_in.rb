module Identity
  # A right password still waiting for the second factor. Like a session, only the digest of its token is stored; it is
  # never looked up as a session, so it cannot authenticate anything.
  class PendingSignIn < ApplicationRecord
    TTL = 10.minutes

    belongs_to :user

    attr_reader :token

    def self.issue!(user:, ip: nil, user_agent: nil, now: Time.current)
      token = SecureRandom.urlsafe_base64(32)
      create!(
        user:, token_digest: Session.digest(token), ip:, expires_at: now + TTL,
        user_agent: user_agent&.truncate(Session::USER_AGENT_LIMIT, omission: "")
      ).tap { |pending| pending.instance_variable_set(:@token, token) }
    end

    def self.find_active_by_token(token, now: Time.current)
      return if token.blank?

      where(consumed_at: nil).where("expires_at > ?", now).find_by(token_digest: Session.digest(token))
    end

    def self.consume_all_for(user, now: Time.current)
      where(user_id: user.id, consumed_at: nil).update_all(consumed_at: now, updated_at: now)
    end

    # True only for the one request that spends it.
    def consume!(now: Time.current)
      self.class.where(id:, consumed_at: nil).update_all(consumed_at: now, updated_at: now) == 1
    end
  end
end
