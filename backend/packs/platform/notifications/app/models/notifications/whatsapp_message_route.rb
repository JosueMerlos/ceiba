module Notifications
  # Which tenant sent a WhatsApp message (global table: the webhook reads it before knowing the tenant). The recipient is
  # only a RecipientDigest. Written by WhatsappChannel when Meta accepts a message.
  class WhatsappMessageRoute < ApplicationRecord
    # How far back a hand-written BAJA reaches: every company that wrote to that number in this window.
    RETENTION = 60.days

    def self.recent_for(digest, now: Time.current) = where(recipient_digest: digest, sent_at: (now - RETENTION)..)
  end
end
