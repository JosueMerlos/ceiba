module Access
  # A principal tied to ONE organization and without memberships: what it may do there comes from `granted_keys`, and it
  # never gets customers' personal data.
  module SingleOrganization
    include MembershipChecks

    def masks_pii? = true
    def organization_ids = [ organization_id ]

    def activate!(target_organization_id)
      raise ArgumentError, "La credencial es de otra organización" unless target_organization_id == organization_id

      ensure_current_tenant!(target_organization_id)
      rows = granted_keys.map { |key| [ "organization", nil, nil, key, nil ] }
      use_grants(target_organization_id, Grants.new(rows))
    end
  end
end
