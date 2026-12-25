module Appointments
  module Summary
    # Attended appointments per day, week or month of the period on the company's wall clock, zeros included.
    module Series
      Bucket = Data.define(:from, :attended)
      Result = Data.define(:unit, :buckets)

      def self.call(completed:, period:)
        counts = completed.group(WallClock.bucket(:starts_at, unit: period.bucket_unit, time_zone: period.time_zone)).count
        by_bucket = counts.transform_keys { period.bucket_for(it) }
        Result.new(unit: period.bucket_unit, buckets: period.buckets.map { Bucket.new(from: it, attended: by_bucket.fetch(it, 0)) })
      end
    end
  end
end
