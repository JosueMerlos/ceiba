module Access
  # A program's credential for one organization. TENANT table. It never expires on its own: `expires_at` is only written
  # when the key is rotated, and `revoked_at` cuts it at once.
  class ApiKey < ApplicationRecord
    MAX_ACTIVE = 2
    ROTATION_OVERLAP = 7.days

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    validates :name, presence: true, length: { maximum: 60 }, format: { without: /\p{Cc}/ }
    validates :scopes, presence: true
    validate :scopes_must_be_grantable, if: :scopes_changed?

    scope :active, ->(now = Time.current) { where(revoked_at: nil).where("expires_at IS NULL OR expires_at > ?", now) }

    # SHA-256 and not bcrypt: the token has ample entropy and the key is found by this value.
    def self.digest(token) = OpenSSL::Digest::SHA256.hexdigest(token.to_s)

    # Only the sole active key that is not already ending can be rotated, so that there are never more than two.
    def self.rotatable_among(active) = (active.first if active.one? && active.first.expires_at.nil?)

    # What the audit keeps of a key: never its digest.
    def audit_summary = { name:, scopes:, prefix: }

    private

    def scopes_must_be_grantable
      return if scopes.blank?

      errors.add(:scopes, "incluye un permiso que no existe") if (scopes - Access.api_scopes.keys).any?
      # A program that books has to see what it books: the answer of a write is a reading of it.
      errors.add(:scopes, "no puede escribir sin leer el mismo módulo") if scopes.any? { it.start_with?("write:") && !scopes.include?(it.sub("write:", "read:")) }
    end
  end
end
