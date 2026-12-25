module Backoffice
  # How each pilot business is doing, week by week: counts and percentages, never a person nor money. Reads every ACTIVE
  # organization inside its own read-only context, so row level security holds and nothing is read across them.
  module BusinessMetrics
    PERIODS = { "4_weeks" => 4, "8_weeks" => 8, "since_signup" => nil }.freeze

    module_function

    # Businesses without a complete week yet are left out.
    def index(period:, now: Time.current)
      reports = active_organizations.order(:name, :id).filter_map do |organization|
        report = report_for(organization, period:, now:)
        report if report.mondays.any?
      end

      { period: period_of(period, reports.flat_map(&:mondays)), overall: Overall.call(reports.map(&:row)), organizations: reports.map(&:row) }
    end

    # Raises ActiveRecord::RecordNotFound for a suspended organization too: it has no metrics.
    def show(organization_id, period:, now: Time.current)
      report = report_for(active_organizations.find(organization_id), period:, now:)

      { period: period_of(period, report.mondays), organization: report.row, weeks: report.weeks }
    end

    def active_organizations = Tenancy::OperatorDirectory.organizations.where(status: "active")

    def report_for(organization, period:, now:)
      Tenancy.with_context(organization:, read_only: true) do
        zone = Tenancy::BusinessTimeZone.for_organization
        mondays = CompleteWeeks.call(created_at: organization.created_at, time_zone: zone, now:)
        mondays = mondays.last(PERIODS.fetch(period)) if PERIODS.fetch(period)
        Report.new(organization:, mondays:, counts: weekly_counts(mondays, zone), team: team_counts(mondays))
      end
    end

    def team_counts(mondays)
      return {} if mondays.empty?

      Access::TeamActivity.daily_counts(from: mondays.first, to: mondays.last + 6)
    end

    # { monday => [WeeklyCounts] } of every company and every module that reports, enabled today or not: history stays.
    def weekly_counts(mondays, time_zone)
      return {} if mondays.empty?

      sources = Modules.registry.all.filter_map(&:weekly_metrics).map(&:constantize)
      Tenancy::Directory.companies.to_a.product(sources).flat_map do |company, source|
        source.call(company:, from: mondays.first, to: mondays.last + 6, time_zone:)
      end.group_by(&:from)
    end

    # The stretch covered by the businesses shown; "since signup" has a different start for each, so only one business has it.
    def period_of(key, mondays)
      return { key:, from: nil, to: nil } if mondays.empty?

      { key:, from: mondays.min.iso8601, to: (mondays.max + 6).iso8601 }
    end
    private_class_method :active_organizations, :report_for, :team_counts, :weekly_counts, :period_of
  end
end
