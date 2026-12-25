module Backoffice
  module BusinessMetrics
    # Did no-shows go down since before the business joined? Compared in whole points; with too few finished appointments
    # nothing is said.
    Comparison = Data.define(:result, :points) do
      def self.call(finished:, no_shows:, baseline:)
        return new("few", nil) if finished < self::MINIMUM_FINISHED
        return new("no_baseline", nil) unless baseline

        difference = Percent.of(no_shows, finished) - baseline
        new({ -1 => "lower", 0 => "same", 1 => "higher" }.fetch(difference <=> 0), difference.abs)
      end
    end
    Comparison::MINIMUM_FINISHED = 20
  end
end
