module Tenancy
  # Whether a public slug can be taken, for the operator's signup form, with free alternatives when it cannot. Slugs are
  # unique across all organizations, so this is a privileged path listed in AllowedFiles of Ceiba/TenantBypass; it reads
  # slugs only. The database still decides at signup time.
  module SlugAvailability
    Result = Data.define(:available, :reason, :suggestions)
    SUGGESTIONS = 2
    MAX_LENGTH = 40

    module_function

    def call(value)
      slug = Company.normalize_value_for(:slug, value.to_s)
      return unavailable("invalid") unless Company::SLUG_FORMAT.match?(slug)
      return unavailable("reserved") if Company::RESERVED_SLUGS.include?(slug)
      return Result.new(available: true, reason: nil, suggestions: []) if taken([ slug ]).empty?

      unavailable("taken", suggestions_for(slug))
    end

    def unavailable(reason, suggestions = []) = Result.new(available: false, reason:, suggestions:)

    def suggestions_for(slug)
      candidates = (2..20).map { |number| "#{slug[0, MAX_LENGTH - number.to_s.length - 1]}-#{number}" }
      (candidates - taken(candidates)).first(SUGGESTIONS)
    end

    def taken(slugs)
      Company.connection.select_values(Company.sanitize_sql([ "SELECT * FROM cross_tenant_taken_slugs(ARRAY[?]::text[])", slugs ]))
    end
    private_class_method :unavailable, :suggestions_for, :taken
  end
end
