module Notifications
  # A signed WhatsApp webhook event, stored before processing (global table: no tenant yet). The payload holds the
  # customer's phone and text, so it is encrypted and cleared once processed.
  class WhatsappInboundEvent < ApplicationRecord
    KINDS = %w[message status].freeze
    RETENTION = 30.days

    encrypts :payload
    serialize :payload, coder: JSON

    validates :kind, inclusion: { in: KINDS }
  end
end
