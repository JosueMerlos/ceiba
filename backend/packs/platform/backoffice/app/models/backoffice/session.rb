module Backoffice
  # Operator session backed by the DB, with the same token scheme as the panel's: only its SHA-256 digest is stored.
  #
  # A session is either PENDING (password checked, second factor missing) or FULL. A pending one never becomes full: it is
  # revoked and a new one issued, so the token rotates. Nothing looks up "any session": callers ask for one kind.
  class Session < ApplicationRecord
    self.table_name = "platform_sessions"

    PENDING_LIFETIME = 10.minutes
    IDLE_TIMEOUT = 30.minutes
    ABSOLUTE_LIFETIME = 12.hours
    TOUCH_INTERVAL = 1.minute
    USER_AGENT_LIMIT = 255

    belongs_to :staff

    attr_reader :token

    scope :live, lambda { |now|
      where(revoked_at: nil).where("platform_sessions.expires_at > ?", now).joins(:staff).where(platform_staff: { active: true })
    }

    def self.digest(token) = OpenSSL::Digest::SHA256.hexdigest(token.to_s)

    def self.issue_pending!(staff:, ip: nil, user_agent: nil, now: Time.current)
      issue!(staff:, ip:, user_agent:, now:, mfa_verified_at: nil, expires_at: now + PENDING_LIFETIME)
    end

    def self.issue_full!(staff:, ip: nil, user_agent: nil, now: Time.current)
      issue!(staff:, ip:, user_agent:, now:, mfa_verified_at: now, expires_at: now + ABSOLUTE_LIFETIME)
    end

    # A cookie is raw bytes: invalid UTF-8 would raise further down and answer 500, revealing the route.
    def self.usable?(token) = token.to_s.valid_encoding? && token.present?
    private_class_method :usable?

    def self.find_pending(token, now: Time.current)
      return unless usable?(token)

      live(now).where(mfa_verified_at: nil).find_by(token_digest: digest(token))
    end

    def self.find_full(token, now: Time.current)
      return unless usable?(token)

      live(now).where.not(mfa_verified_at: nil).where("last_seen_at > ?", now - IDLE_TIMEOUT).find_by(token_digest: digest(token))
    end

    # Expired or not, but past the second factor: only good for ending it, never for authenticating.
    def self.find_unrevoked(token)
      return unless usable?(token)

      where.not(mfa_verified_at: nil).find_by(token_digest: digest(token), revoked_at: nil)
    end

    def self.issue!(staff:, ip:, user_agent:, now:, **attributes)
      token = SecureRandom.urlsafe_base64(32)
      create!(
        staff:, token_digest: digest(token), ip:, user_agent: user_agent&.truncate(USER_AGENT_LIMIT, omission: ""),
        last_seen_at: now, **attributes
      ).tap { |session| session.instance_variable_set(:@token, token) }
    end
    private_class_method :issue!

    def touch_activity!(now: Time.current)
      return if last_seen_at > now - TOUCH_INTERVAL

      update_columns(last_seen_at: now, updated_at: now)
    end

    # True only for the caller that actually revoked it: two requests racing for the same session get one winner.
    def revoke!(now: Time.current)
      self.class.where(id:, revoked_at: nil).update_all(revoked_at: now, updated_at: now) == 1
    end
  end
end
