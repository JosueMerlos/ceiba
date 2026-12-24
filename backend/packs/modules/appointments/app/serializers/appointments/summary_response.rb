module Appointments
  # The body of the business overview: counts and money, with no customer data.
  module SummaryResponse
    module_function

    def call(result, branches:, available:)
      comparison = result.comparison
      { data: { period: period(result.period), scope: scope(branches, available), figures: figures(result.figures),
                comparison: { from: comparison.from, through: comparison.through, first_period: comparison.first_period,
                              figures: comparison.figures && figures(comparison.figures) },
                series: { unit: result.series.unit, buckets: result.series.buckets.map(&:to_h) },
                top_services: result.top_services.map(&:to_h), top_professionals: result.top_professionals.map(&:to_h),
                branch_ranking: result.branch_ranking&.map(&:to_h), today: result.today&.to_h } }
    end

    def period(period)
      { unit: period.unit, from: period.from, to: period.to, through: period.through, in_progress: period.in_progress?,
        time_zone: period.time_zone }
    end

    # `branches` is what the figures cover; `available` what the caller can switch to.
    def scope(branches, available)
      { branch: branches.size == 1 ? { id: branches.first.id, name: branches.first.name } : nil,
        branches: available.map { { id: it.id, name: it.name, active: it.status == "active" } } }
    end

    def figures(figures) = figures.to_h.merge(revenue: figures.revenue.to_h)
    private_class_method :period, :scope, :figures
  end
end
