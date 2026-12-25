module Tenancy
  # The ONLY anonymous, cross-organization reader: it finds a company by its public slug (unique across all organizations)
  # when there is no tenant yet, so a public page can open the right tenant context. It is a privileged path listed in
  # AllowedFiles of Ceiba/TenantBypass (CODEOWNERS review). It reads one company and its organization, both readonly, and
  # nothing else; every other read stays inside Tenancy.with_context.
  #
  # Row level security hides every company until an organization is set, so the lookup goes through a function.
  module PublicDirectory
    module_function

    # { organization:, company: } or nil (also nil when the organization is suspended, unless `allow_suspended`: only the
    # signed link of an appointment already booked asks for it). The slug is normalized as Company does; one that cannot be a slug (wrong format,
    # reserved, not a String) is nil without touching the database.
    def company_by_slug(slug, allow_suspended: false)
      slug = Company.normalize_value_for(:slug, slug) if slug.is_a?(String)
      return unless possible_slug?(slug)

      source = Company.sanitize_sql([ "cross_tenant_company_by_slug(?) AS companies", slug ])
      company = ActsAsTenant.without_tenant { Company.readonly.from(source).take }
      return unless company

      organization = Organization.readonly.find(company.organization_id)
      # A suspended organization cannot operate, so for an anonymous caller its company is a closed door, as for the panel.
      return unless organization.active? || allow_suspended

      { organization:, company: }
    end

    def possible_slug?(slug) = slug.is_a?(String) && Company::SLUG_FORMAT.match?(slug) && Company::RESERVED_SLUGS.exclude?(slug)
    private_class_method :possible_slug?
  end
end
