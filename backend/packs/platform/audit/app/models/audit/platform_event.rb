module Audit
  # Row of platform_audit_events (global). Private to the pack; written via Audit.record_platform.
  class PlatformEvent < ApplicationRecord
    self.table_name = "platform_audit_events"

    validates :action, presence: true

    def readonly? = persisted? || super
  end
end
