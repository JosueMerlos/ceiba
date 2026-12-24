module Access
  # Who owns each organization, across all of them: for the operator's listing. Only ids.
  module OrganizationOwners
    module_function

    # { organization_id => user_id } with the longest-standing owner of each; an organization without one is absent.
    def user_ids_by_organization(organization_ids)
      MembershipDirectory.owners_of(organization_ids).each_with_object({}) { |(organization_id, user_id), owners| owners[organization_id] ||= user_id }
    end

    def organization_ids_owned_by(user_ids) = MembershipDirectory.organization_ids_owned_by(user_ids)
  end
end
