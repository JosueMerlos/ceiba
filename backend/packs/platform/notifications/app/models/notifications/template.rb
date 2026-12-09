module Notifications
  # A company's editable copy of a message (key + channel). `content` holds the channel's texts with {{placeholders}}.
  class Template < ApplicationRecord
    self.table_name = "notification_templates"

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    validates :company_id, :key, presence: true
    validates :channel, inclusion: { in: Channels::KEYS }
  end
end
