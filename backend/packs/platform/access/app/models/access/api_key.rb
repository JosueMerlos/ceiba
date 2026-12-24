module Access
  # A program's credential for one organization. TENANT table. It never expires on its own: `expires_at` is only written
  # when the key is rotated, and `revoked_at` cuts it at once.
  class ApiKey < ApplicationRecord
    MAX_ACTIVE = 2
    ROTATION_OVERLAP = 7.days

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    validates :name, presence: true, length: { maximum: 60 }, format: { without: /\p{Cc}/ }
    validates :scopes, presence: true

    scope :active, ->(now = Time.current) { where(revoked_at: nil).where("expires_at IS NULL OR expires_at > ?", now) }

    # SHA-256 and not bcrypt: the token has ample entropy and the key is found by this value.
    def self.digest(token) = OpenSSL::Digest::SHA256.hexdigest(token.to_s)
  end
end
