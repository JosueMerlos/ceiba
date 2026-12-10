module Appointments
  # Everything the public booking page needs, in one body (components.schemas.PublicBookingPage): the company, its brand, the
  # branches that take public bookings with their weekly hours and their own prices, the bookable services and who does each
  # one. With public booking off in the company it keeps the company and its branches (the page shows how to call) and nothing
  # else. Cached briefly, like the public availability, because many anonymous visitors open the same page. Must run inside the
  # company's tenant context, after the module gate.
  #
  # Bookable means: an active branch with public booking on, an active professional assigned to one of those branches, and an
  # active service at least one of them does. A professional's contact data never goes out.
  module PublicBookingPage
    TTL = 30.seconds
    RACE_CONDITION_TTL = 5.seconds
    # Part of the cache key: bump it when the shape of the body changes.
    VERSION = "1".freeze

    module_function

    def call(company:)
      Rails.cache.fetch("appointments/public-booking-page/v#{VERSION}/#{company.id}", expires_in: TTL, race_condition_ttl: RACE_CONDITION_TTL) do
        build(company)
      end
    end

    def build(company)
      enabled = booking_enabled?(company)
      branches = ::Tenancy::Directory.branches.where(company_id: company.id).order(:name).select(&:active?)
      branches = branches.select { booking_enabled?(company, it) } if enabled
      catalog = enabled ? Catalog.load(company:, branches:) : Catalog.empty

      {
        company: { name: company.name, slug: company.slug, currency: company.currency, booking_enabled: enabled },
        branding: ::Tenancy::BrandingSerializer.new(company).serializable_hash,
        branches: branches.map { branch_body(it, catalog) },
        services: catalog.services.map { it.slice(:id, :name, :category, :duration_minutes, :price_minor).symbolize_keys },
        professionals: catalog.professionals.map do |person|
          { id: person.id, display_name: person.display_name, service_ids: person.service_ids & catalog.service_ids,
            branch_ids: person.branch_ids & branches.map(&:id) }
        end
      }
    end

    def branch_body(branch, catalog)
      { id: branch.id, name: branch.name, address: branch.address, phone_e164: branch.phone_e164, time_zone: branch.time_zone,
        weekly_hours: catalog.hours.fetch(branch.id, []).map do |slot|
          { weekday: slot.weekday, opens_at: WeeklySchedule.clock(slot.starts_at_local), closes_at: WeeklySchedule.clock(slot.ends_at_local) }
        end,
        service_overrides: catalog.overrides.fetch(branch.id, []).map { it.slice(:service_id, :duration_minutes, :price_minor).symbolize_keys } }
    end

    # The settings are resolved per branch (two small reads each): a company has a handful of branches.
    def booking_enabled?(company, branch = nil) = ::Modules.settings_for(:appointments, company:, branch:)["public_booking_enabled"] == true

    # The bookable catalog of the given branches, read with a fixed number of queries.
    Catalog = Data.define(:services, :professionals, :hours, :overrides) do
      def self.empty = new(services: [], professionals: [], hours: {}, overrides: {})

      def self.load(company:, branches:)
        branch_ids = branches.map(&:id)
        people = Professional.active.where(company_id: company.id)
                             .where(id: ProfessionalBranchAssignment.where(company_id: company.id, branch_id: branch_ids).select(:professional_id))
                             .preload(:branch_assignments, :professional_services).order(:display_name).to_a
        offered = people.flat_map(&:service_ids).uniq
        services = Service.active.where(company_id: company.id, id: offered).order(:position, :name).to_a
        service_ids = services.map(&:id)
        people = people.select { (it.service_ids & service_ids).any? }
        new(services:, professionals: people,
            hours: WeeklySchedule.where(branch_id: branch_ids, owner_type: "branch").order(:weekday, :starts_at_local).group_by(&:branch_id),
            overrides: BranchServiceOverride.where(branch_id: branch_ids, service_id: service_ids).order(:service_id).group_by(&:branch_id))
      end

      def service_ids = services.map(&:id)
    end
  end
end
