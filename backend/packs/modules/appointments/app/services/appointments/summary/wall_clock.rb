module Appointments
  module Summary
    # The day, week or month of an appointment on the company's wall clock.
    module WallClock
      COLUMNS = %w[starts_at created_at first_sent].freeze

      # All of them are UTC timestamps without time zone.
      def self.bucket(column, unit:, time_zone:)
        column = COLUMNS.fetch(COLUMNS.index(column.to_s) || COLUMNS.size)
        Arel.sql(Appointment.sanitize_sql([ "date_trunc(?, #{column} AT TIME ZONE 'UTC' AT TIME ZONE ?)::date", unit, time_zone ]))
      end
    end
  end
end
