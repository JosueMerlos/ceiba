module Appointments
  module Summary
    # A calendar month, quarter or year on the company's wall clock, plus the stretch of the previous one it is compared with.
    # Pure values: no queries.
    class Period
      MONTHS = { "month" => 1, "quarter" => 3, "year" => 12 }.freeze
      UNITS = MONTHS.keys.freeze
      BUCKET_UNITS = { "month" => "day", "quarter" => "week", "year" => "month" }.freeze

      attr_reader :unit, :from, :to, :through, :previous_from, :previous_through, :time_zone

      def initialize(unit:, date:, zone:, now:)
        @unit = unit
        @time_zone = zone
        @zone = ActiveSupport::TimeZone[zone]
        @now = now.in_time_zone(@zone)
        @from = first_day(date)
        @to = @from.next_month(months) - 1
        @through = in_progress? ? @now.to_date : @to
        @previous_from = @from.prev_month(months)
        @previous_through = (previous_cut - 1.second).to_date
      end

      def in_progress? = (from..to).cover?(@now.to_date)

      # Measured instants: an unfinished period stops at `now`.
      def range = start_of(from).utc...(in_progress? ? @now : start_of(to + 1)).utc

      def previous_range = start_of(previous_from).utc...previous_cut.utc

      def bucket_unit = BUCKET_UNITS.fetch(unit)

      # First day of every bucket up to `through`; a week that starts before the period is clipped to it.
      def buckets
        case bucket_unit
        when "day" then (from..through).to_a
        when "week" then from.beginning_of_week.step(through, 7).map { bucket_for(it) }
        else (0..).lazy.map { from.next_month(it) }.take_while { it <= through }.to_a
        end
      end

      def bucket_for(date) = [ date, from ].max

      private

      def months = MONTHS.fetch(unit)

      def first_day(date)
        case unit
        when "month" then date.beginning_of_month
        when "quarter" then date.beginning_of_quarter
        else date.beginning_of_year
        end
      end

      def start_of(date) = @zone.local(date.year, date.month, date.day)

      # Same day and time one period back. When that day does not exist (March 31 -> February), the whole target month counts,
      # so the cut is the start of the following one instead of an earlier day at the same time.
      def previous_cut
        @previous_cut ||= if in_progress?
          day = @now.to_date
          target = day.prev_month(months)
          if target.day == day.day
            @zone.local(target.year, target.month, target.day, @now.hour, @now.min, @now.sec)
          else
            start_of(target.next_month.beginning_of_month)
          end
        else
          start_of(from)
        end
      end
    end
  end
end
