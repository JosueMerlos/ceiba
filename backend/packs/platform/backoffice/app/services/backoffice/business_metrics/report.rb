module Backoffice
  module BusinessMetrics
    # One organization over the weeks asked: its row in the list and its weeks, oldest first.
    class Report
      attr_reader :mondays

      def initialize(organization:, mondays:, counts:)
        @organization = organization
        @mondays = mondays
        @counts = counts
      end

      def row
        @row ||= begin
          totals = Figures.call(@counts.values.flatten, weeks: @mondays.size)
          baseline = @organization.baseline_no_show_percent
          { id: @organization.id, name: @organization.name, created_at: @organization.created_at.iso8601, weeks_count: @mondays.size,
            baseline_no_show_percent: baseline, totals:,
            comparison: Comparison.call(finished: totals[:finished], no_shows: totals[:no_shows], baseline:).to_h }
        end
      end

      def weeks
        @weeks ||= @mondays.map { |monday| { from: monday.iso8601 }.merge(Figures.call(@counts.fetch(monday, []), weeks: 1)) }
      end
    end
  end
end
