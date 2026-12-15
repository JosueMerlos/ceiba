module Notifications
  # The delivery log: one row per request and channel, never the address. `payload` (the caller's data) is encrypted and
  # kept only while pending, which the database enforces.
  class Delivery < ApplicationRecord
    self.table_name = "deliveries"

    STATUSES = %w[pending sent failed skipped_no_consent skipped_no_address skipped_obsolete].freeze

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    encrypts :payload

    validates :company_id, :customer_id, :template_key, :idempotency_key, presence: true
    validates :channel, inclusion: { in: Channels::KEYS }
    validates :purpose, inclusion: { in: -> { Purposes.all } }
    validates :status, inclusion: { in: STATUSES }

    def pending? = status == "pending"

    def data = payload ? JSON.parse(payload) : {}

    def result = DeliveryResult.new(id:, channel:, status:)
  end
end
