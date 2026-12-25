module Events
  # Lets the relay build events of ALL organizations at once, from what its claim function returns. A privileged path: the
  # file is in AllowedFiles of Ceiba/TenantBypass (.rubocop.yml) and every change here needs review.
  #
  # It only READS outbox data. State writes (published_at, attempts) are done by the caller organization by
  # organization, inside Tenancy.with_context, so they go through the write guard.
  module CrossTenant
    def self.read(&) = ActsAsTenant.without_tenant(&)
  end
end
