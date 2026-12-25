module Appointments
  # The business overview of one period at the branches the caller is already authorized for: counts and money, never a
  # customer. Every query aggregates in SQL; their number does not depend on how much data there is. Must run inside a tenant
  # context.
  module Summary
    PeriodOutOfRange = Class.new(StandardError)
    FIRST_YEAR = 2000
    Result = Data.define(:period, :figures, :comparison, :series, :top_services, :top_professionals, :branch_ranking, :today)
    # `figures` is nil when the compared stretch had no bookings.
    Comparison = Data.define(:from, :through, :first_period, :figures)

    module_function

    def call(company:, branches:, unit:, date: nil, now: Time.current)
      zone = time_zone(company)
      today = now.in_time_zone(zone).to_date
      period = Period.new(unit:, date: date || today, zone:, now:)
      raise PeriodOutOfRange unless period.from <= today && period.from.year >= FIRST_YEAR
      branch_ids = branches.map(&:id)
      completed = Scope.appointments(company:, branch_ids:, range: period.range).where(status: "completed")

      # One branch gets its day; several are compared with each other.
      only = branches.first if branches.one?

      Result.new(period:,
                 figures: Figures.call(branch_ids:, company:, range: period.range),
                 comparison: comparison(company, branch_ids, period),
                 series: Series.call(completed:, period:),
                 top_services: Rankings.services(completed:, company:),
                 top_professionals: Rankings.professionals(completed:, company:),
                 branch_ranking: (Rankings.branches(completed:, branches:) if branches.many?),
                 today: (Today.call(company:, branch: only, now:) if only))
    end

    # A company has no time zone of its own: its oldest branch gives it, whatever the scope, so branches add up to the total.
    def time_zone(company)
      Tenancy::Directory.branches.where(company_id: company.id).order(:created_at, :id).pick(:time_zone) || "UTC"
    end

    def comparison(company, branch_ids, period)
      figures = Figures.call(branch_ids:, company:, range: period.previous_range)
      history = Scope.appointments(company:, branch_ids:).blocking.where(starts_at: ...period.range.begin)
      Comparison.new(from: period.previous_from, through: period.previous_through, first_period: !history.exists?,
                     figures: figures.bookings.zero? ? nil : figures)
    end
    private_class_method :comparison
  end
end
