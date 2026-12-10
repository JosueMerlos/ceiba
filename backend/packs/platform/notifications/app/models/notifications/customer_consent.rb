module Notifications
  # One grant of consent (Ley 787). Logically append-only: revoking fills revoked_at once, granting again is a new row.
  # Private: other packs go through Notifications::Consent.
  class CustomerConsent < ApplicationRecord
    self.table_name = "consents"

    SOURCES = %w[public_booking staff_entry import whatsapp_reply].freeze
    # `archive`: withdrawn by archiving the customer, not by them.
    REVOKE_SOURCES = (SOURCES + %w[self_service archive]).freeze

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    scope :current, -> { where(revoked_at: nil) }

    validates :company_id, :customer_id, :granted_at, presence: true
    validates :purpose, inclusion: { in: -> { Purposes.with_consent } }
    validates :channel, inclusion: { in: Channels::KEYS }
    validates :source, inclusion: { in: SOURCES }
    validates :revoke_source, inclusion: { in: REVOKE_SOURCES }, allow_nil: true
    validates :notice_version, presence: true
  end
end
