module Backoffice
  module BusinessMetrics
    # The three headline cards, over every business shown.
    module Overall
      def self.call(rows)
        sums = %i[online created reminded confirmed].to_h { |field| [ field, rows.sum { it[:totals][field] } ] }
        results = rows.map { it[:comparison][:result] }

        sums.merge(
          improved: results.count("lower"), comparable: results.count { %w[lower higher same].include?(it) },
          online_percent: Percent.of(sums[:online], sums[:created]), confirmed_percent: Percent.of(sums[:confirmed], sums[:reminded])
        )
      end
    end
  end
end
