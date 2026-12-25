module Tenancy
  # A company has no time zone of its own: its oldest branch gives it, so branches add up to the company's total. An
  # organization takes the one of its oldest company. Must run inside a tenant context.
  module BusinessTimeZone
    FALLBACK = "UTC".freeze

    module_function

    def for_company(company_id)
      Directory.branches.where(company_id:).order(:created_at, :id).pick(:time_zone) || FALLBACK
    end

    def for_organization
      company_id = Directory.companies.order(:created_at, :id).pick(:id)
      company_id ? for_company(company_id) : FALLBACK
    end
  end
end
