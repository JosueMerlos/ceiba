module Access
  # An offer of a role to an email address. TENANT table. The state is derived from the timestamps (see the migration).
  class Invitation < ApplicationRecord
    LIFETIME = 7.days
    INVITER_TYPES = %w[user platform_staff].freeze
    # Look-alike whitespace and invisible format characters would let two addresses read the same.
    FORBIDDEN_IN_EMAIL = /[[:space:]\p{Cc}\p{Cf}]/

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    belongs_to :role, class_name: "Access::Role"

    enum :scope_level, Role::SCOPE_LEVELS.index_by(&:itself), validate: true

    before_validation { self.scope_level = role.scope_level if role }

    # Forbidden characters inside the address are left in place for the validation to reject: NFKC would turn a
    # non-breaking space into an ordinary one and hide it.
    normalizes :email, with: ->(email) { InvitationEmail.normalize(email) }

    validates :email, presence: true, length: { maximum: 254 }, format: { with: URI::MailTo::EMAIL_REGEXP, allow_blank: true }
    validates :full_name, presence: true
    validates :invited_by_type, inclusion: { in: INVITER_TYPES }

    def status
      return "accepted" if accepted_at
      return "revoked" if revoked_at

      expires_at > Time.current ? "pending" : "expired"
    end
  end
end
