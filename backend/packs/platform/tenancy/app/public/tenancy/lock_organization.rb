module Tenancy
  # Serializes changes to an organization as a whole (who owns it, who can do what) until the caller's transaction ends.
  # NO KEY UPDATE, not the default FOR UPDATE: every tenant INSERT takes KEY SHARE on the organization through its FK,
  # and a lock that conflicted with it would stall bookings.
  module LockOrganization
    def self.call(organization_id)
      raise ArgumentError, "LockOrganization necesita una transacción abierta" unless ApplicationRecord.connection.transaction_open?

      Organization.lock("FOR NO KEY UPDATE").find(organization_id)
    end
  end
end
