module Backoffice
  module BusinessMetrics
    # The Mondays of the weeks, Monday to Sunday on the business's wall clock, that fit whole between signup and now.
    module CompleteWeeks
      def self.call(created_at:, time_zone:, now:)
        zone = ActiveSupport::TimeZone[time_zone]
        signup = created_at.in_time_zone(zone)
        first = signup.beginning_of_week
        first += 1.week if first < signup
        first = first.to_date
        last = now.in_time_zone(zone).to_date.beginning_of_week - 7

        first.step(last, 7).to_a
      end
    end
  end
end
