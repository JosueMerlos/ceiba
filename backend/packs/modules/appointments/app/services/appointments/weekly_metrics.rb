module Appointments
  # What one company did each week, for the platform's pilot report (declared in the module's manifest). Counts only. Its
  # queries aggregate the whole stretch at once, so their number does not depend on how many weeks are asked. Must run inside
  # a tenant context.
  class WeeklyMetrics
    def self.call(...) = new(...).call

    # `from` is a Monday and `to` the Sunday that closes the last week, on the wall clock of `time_zone`.
    def initialize(company:, from:, to:, time_zone:)
      @company = company
      @mondays = from.step(to, 7).to_a
      @time_zone = time_zone
      zone = ActiveSupport::TimeZone[time_zone]
      @range = from.in_time_zone(zone)...(to + 1).in_time_zone(zone)
    end

    def call
      outcomes = attendance
      bookings = creation
      reminders = reminders_by_week
      @mondays.map do |monday|
        attended, no_shows = outcomes.fetch(monday, [ 0, 0 ])
        created, online = bookings.fetch(monday, [ 0, 0 ])
        reminded, confirmed = reminders.fetch(monday, [ 0, 0 ])
        Modules::WeeklyCounts.new(from: monday, finished: attended + no_shows, no_shows:, created:, online:, reminded:, confirmed:)
      end
    end

    private

    def appointments = Appointment.where(company_id: @company.id)

    def by_week(scope, column, *counts)
      scope.group(Summary::WallClock.bucket(column, unit: "week", time_zone: @time_zone))
           .pluck(Summary::WallClock.bucket(column, unit: "week", time_zone: @time_zone), *counts)
           .to_h { |monday, *values| [ monday, values ] }
    end

    def attendance
      by_week(appointments.where(starts_at: @range, status: %w[completed no_show]), :starts_at, *Summary::AppointmentCounts.outcomes)
    end

    # Original bookings by when they were made, cancelled ones included: a moved appointment counts once.
    def creation
      by_week(appointments.where(created_at: @range, rescheduled_from_id: nil), :created_at,
              Arel.star.count, Summary::AppointmentCounts.count_where(Appointment.booked_online_condition))
    end

    # An appointment counts once, in the week of its first sent reminder, and as confirmed if its thank-you exists.
    def reminders_by_week
      first_reminders.each_with_object({}) do |(sent_at, confirmed), weeks|
        week = weeks[sent_at.in_time_zone(@time_zone).to_date.beginning_of_week] ||= [ 0, 0 ]
        week[0] += 1
        week[1] += 1 if confirmed
      end
    end

    # [first sent_at, confirmed] per appointment first reminded inside the range. Only the range's deliveries are joined; the
    # ones reminded before it are excluded by key.
    def first_reminders
      dispatches = ReminderDispatch.arel_table
      sent = Notifications::DeliveryLog.sent(template: ScheduleReminders::TEMPLATE).where(company_id: @company.id)
      in_range = sent.where(sent_at: @range).arel.as("sent")
      thanks = Notifications::DeliveryLog.recorded(template: ConfirmAttendance::THANKS_TEMPLATE).where(company_id: @company.id).arel.as("thanks")
      thanks_key = Arel::Nodes::NamedFunction.new("format", [ Arel::Nodes.build_quoted(ConfirmAttendance::THANKS_KEY), dispatches[:appointment_id] ])
      joins = dispatches.join(in_range).on(in_range[:idempotency_key].eq(dispatches[:idempotency_key]))
                        .join(thanks, Arel::Nodes::OuterJoin).on(thanks[:idempotency_key].eq(thanks_key))
      earlier = ReminderDispatch.where(company_id: @company.id, idempotency_key: sent.where(sent_at: ...@range.begin).reselect(:idempotency_key))

      ReminderDispatch.where(company_id: @company.id)
                      .where.not(appointment_id: earlier.select(:appointment_id))
                      .joins(joins.join_sources)
                      .group(:appointment_id)
                      .pluck(in_range[:sent_at].minimum, Arel::Nodes::NamedFunction.new("bool_or", [ thanks[:idempotency_key].not_eq(nil) ]))
    end
  end
end
