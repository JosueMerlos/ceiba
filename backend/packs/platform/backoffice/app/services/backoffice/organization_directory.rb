module Backoffice
  # What the operator sees of the organizations. It is the pack's only cross-tenant reader: row level security hides other
  # organizations' rows, so it asks functions that return only slugs and counts. Grouped queries: their number does not grow
  # with the page.
  module OrganizationDirectory
    PAGE_SIZE = 25
    STATUSES = %w[active suspended].freeze

    module_function

    # [rows, page meta], newest first.
    def page(query: nil, status: nil, unaccepted_owner: false, after: nil)
      scope = Tenancy::OperatorDirectory.organizations
      scope = scope.where(status:) if status
      scope = scope.where(id: matching_ids(query)) if query
      scope = scope.where(id: Access::OwnerInvitations.unaccepted_organization_ids) if unaccepted_owner
      page = Api::Pagination::Cursor.paginate(scope, limit: PAGE_SIZE, after:, order: { created_at: :desc })

      [ rows(page.records), page.meta ]
    end

    def find!(id)
      organization = Tenancy::Directory.organization!(id)
      owner = owner_detail(organization.id)
      owner_invitation = owner_invitations([ organization.id ])[organization.id]

      Tenancy.with_context(organization:) do
        organization.attributes.symbolize_keys.slice(:id, :name, :legal_name, :status).merge(
          created_at: organization.created_at.iso8601, owner:, owner_invitation:, provisioned_by: provisioned_by, companies: companies_of_current_tenant
        )
      end
    end

    def matching_ids(query)
      pattern = "%#{ActiveRecord::Base.sanitize_sql_like(query)}%"
      by_name = Tenancy::OperatorDirectory.organizations.where("name ILIKE ?", pattern).ids
      by_slug = query_rows("SELECT * FROM cross_tenant_organization_ids_by_slug(?)", pattern).map(&:first)
      by_owner = Access::OrganizationOwners.organization_ids_owned_by(Identity::UserDirectory.ids_by_email_fragment(query))

      by_name | by_slug | by_owner
    end

    def query_rows(sql, *binds) = ApplicationRecord.connection.select_rows(ApplicationRecord.sanitize_sql([ sql, *binds ]))

    def rows(organizations)
      ids = organizations.map(&:id)
      slugs = query_rows("SELECT organization_id, slug FROM cross_tenant_company_slugs(ARRAY[?]::uuid[]) ORDER BY created_at", ids).group_by(&:first)
      branches = query_rows("SELECT organization_id, branches_count FROM cross_tenant_branch_counts(ARRAY[?]::uuid[])", ids).to_h
      owners = owners(ids)
      invitations = owner_invitations(ids)

      organizations.map do |organization|
        own_slugs = slugs.fetch(organization.id, []).map(&:last)
        { id: organization.id, name: organization.name, status: organization.status, created_at: organization.created_at.iso8601,
          companies_count: own_slugs.size, branches_count: branches.fetch(organization.id, 0), slugs: own_slugs, owner: owners[organization.id],
          owner_invitation: invitations[organization.id] }
      end
    end

    # { organization_id => { id:, full_name:, email: } }
    def owners(organization_ids)
      user_ids = Access::OrganizationOwners.user_ids_by_organization(organization_ids)
      users = Identity::UserDirectory.summaries(user_ids.values)
      user_ids.transform_values { |user_id| users[user_id]&.to_h }.compact
    end

    def owner_detail(organization_id)
      owner = owners([ organization_id ])[organization_id]
      return unless owner

      accepted_at = Access::OwnerInvitations.accepted_at(organization_id:, user_id: owner[:id])
      owner.merge(accepted_at: accepted_at&.iso8601, two_factor_enabled: Identity::UserTwoFactor.enabled?(owner[:id]))
    end

    # { organization_id => { email:, full_name:, status:, sent_at:, expires_at: } }
    def owner_invitations(organization_ids)
      Access::OwnerInvitations.summaries(organization_ids).transform_values do
        it.to_h.merge(sent_at: it.sent_at.iso8601, expires_at: it.expires_at.iso8601)
      end
    end

    def provisioned_by
      operator_id = Audit.provisioning_operator_id
      operator_id && Staff.where(id: operator_id).pick(:full_name)
    end

    def companies_of_current_tenant
      branches = Tenancy::Directory.branches.order(:created_at).to_a.group_by(&:company_id)

      Tenancy::Directory.companies.order(:created_at).map do |company|
        company.attributes.symbolize_keys.slice(:id, :name, :slug, :currency, :status).merge(
          branches: branches.fetch(company.id, []).map { |branch| { id: branch.id, name: branch.name } },
          modules: Modules.registry.all.map { |manifest| { key: manifest.key, name: manifest.name, enabled: Modules.enabled?(company, manifest.key) } }
        )
      end
    end
    private_class_method :matching_ids, :query_rows, :rows, :owners, :owner_detail, :owner_invitations, :provisioned_by, :companies_of_current_tenant
  end
end
