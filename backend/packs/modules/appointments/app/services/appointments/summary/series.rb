module Appointments
  module Summary
    # Attended appointments per day, week or month of the period on the company's wall clock, zeros included.
    module Series
      Bucket = Data.define(:from, :attended)
      Result = Data.define(:unit, :buckets)

      def self.call(completed:, period:)
        counts = completed.group(Arel.sql(bucket_sql(period))).count
        by_bucket = counts.transform_keys { period.bucket_for(it) }
        Result.new(unit: period.bucket_unit, buckets: period.buckets.map { Bucket.new(from: it, attended: by_bucket.fetch(it, 0)) })
      end

      # `starts_at` is a UTC timestamp without time zone.
      def self.bucket_sql(period)
        Appointment.sanitize_sql([ "date_trunc(?, starts_at AT TIME ZONE 'UTC' AT TIME ZONE ?)::date",
                                   period.bucket_unit, period.time_zone ])
      end
      private_class_method :bucket_sql
    end
  end
end
