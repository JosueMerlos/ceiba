module Backoffice
  # Permission for one operator to read one organization until a fixed instant, with the reason on record.
  class AccessGrant < ApplicationRecord
    self.table_name = "platform_access_grants"

    DURATIONS_MINUTES = [ 30, 60, 240 ].freeze
    MIN_REASON_LENGTH = 20
    MAX_REASON_LENGTH = 500

    belongs_to :staff
    has_many :support_sessions, foreign_key: :grant_id, inverse_of: :grant

    attribute :duration_minutes

    validates :reason, length: { maximum: MAX_REASON_LENGTH }
    validate { errors.add(:reason, :too_short, count: MIN_REASON_LENGTH) if reason.to_s.strip.length < MIN_REASON_LENGTH }
    validates :duration_minutes, inclusion: { in: DURATIONS_MINUTES }, on: :opening

    scope :current, ->(now = Time.current) { where(revoked_at: nil).where("platform_access_grants.expires_at > ?", now) }

    def current?(now = Time.current) = revoked_at.nil? && now < expires_at

    def status(now = Time.current)
      return "revoked" if revoked_at

      current?(now) ? "active" : "expired"
    end
  end
end
