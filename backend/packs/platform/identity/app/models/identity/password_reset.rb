module Identity
  # One link to set a new password: single use, one hour.
  class PasswordReset < ApplicationRecord
    TTL = 1.hour

    belongs_to :user

    attr_reader :token

    def self.issue!(user:, now: Time.current)
      token = SecureRandom.urlsafe_base64(32)
      create!(user:, token_digest: Session.digest(token), expires_at: now + TTL)
        .tap { |reset| reset.instance_variable_set(:@token, token) }
    end

    def self.find_active_by_token(token, now: Time.current)
      return if token.blank?

      where(used_at: nil).where("expires_at > ?", now).find_by(token_digest: Session.digest(token))
    end

    def self.consume_all_for(user, now: Time.current)
      where(user_id: user.id, used_at: nil).update_all(used_at: now, updated_at: now)
    end

    # True only for the one request that uses it.
    def consume!(now: Time.current)
      self.class.where(id:, used_at: nil).update_all(used_at: now, updated_at: now) == 1
    end
  end
end
