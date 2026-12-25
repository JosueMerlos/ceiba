module Backoffice
  module BusinessMetrics
    # The counts of any number of weeks, with their percentages. The one place that computes them: clients only paint.
    module Figures
      FIELDS = %i[finished no_shows created online reminded confirmed].freeze

      def self.call(counts, weeks:)
        totals = FIELDS.to_h { |field| [ field, counts.sum(&field) ] }
        totals.merge(
          no_show_percent: Percent.of(totals[:no_shows], totals[:finished]),
          created_per_day: (totals[:created].fdiv(weeks * 7).round(1) unless weeks.zero?),
          online_percent: Percent.of(totals[:online], totals[:created]),
          confirmed_percent: Percent.of(totals[:confirmed], totals[:reminded]),
          # Daily team usage is not recorded yet: null says "no data", which is not zero.
          team_per_day: nil
        )
      end
    end
  end
end
