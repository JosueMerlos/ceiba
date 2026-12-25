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
              Arel.star.count, Summary::AppointmentCounts.count_where(Appointment.originally_online_condition))
    end

    # An appointment counts once however often it moved, in the week of the first reminder sent to any link of its chain, and
    # as confirmed if any link's thank-you exists. Counted by the database in one query, over a subquery named after its table
    # so that the tenant scope applies to it too.
    def reminders_by_week
      week = Summary::WallClock.bucket(:first_sent, unit: "week", time_zone: @time_zone)
      ReminderDispatch.from(first_reminders, :reminder_dispatches).group(week)
                      .pluck(week, Arel.star.count, Summary::AppointmentCounts.count_where(ReminderDispatch.arel_table[:confirmed]))
                      .to_h { |monday, *values| [ monday, values ] }
    end

    # One row per chain first reminded inside the range. Deliveries are read from the start of the range on, so a confirmation
    # that came after it still counts; the chains reminded before it are excluded. Only a link and the ones it was moved from
    # can have been reminded earlier: a moved appointment gets no more reminders.
    def first_reminders
      dispatches = ReminderDispatch.arel_table
      appointments = Appointment.arel_table
      sent = Notifications::DeliveryLog.sent(template: ScheduleReminders::TEMPLATE).where(company_id: @company.id)
      since_start = sent.where(sent_at: @range.begin..).arel.as("sent")
      join = dispatches.join(since_start).on(since_start[:idempotency_key].eq(dispatches[:idempotency_key]))
                       .join(appointments).on(appointments[:id].eq(dispatches[:appointment_id])
                         .and(appointments[:organization_id].eq(dispatches[:organization_id])))
      earlier = ReminderDispatch.where(company_id: @company.id, idempotency_key: sent.where(sent_at: ...@range.begin).reselect(:idempotency_key))

      ReminderDispatch.where(company_id: @company.id)
                      .joins(join.join_sources)
                      .where.not(Appointment.in_chain_condition(earlier.select(:appointment_id)))
                      .group(:organization_id, Appointment.origin_id)
                      .having("MIN(sent.sent_at) < ?", @range.end)
                      .select(:organization_id, since_start[:sent_at].minimum.as("first_sent"),
                              Arel::Nodes::NamedFunction.new("bool_or", [ thanked ]).as("confirmed"))
    end

    # Correlated, so each appointment is one probe of the key's unique index. Joining on a computed key instead lets the
    # planner, which underestimates the rows of one company, pick a nested loop that grows with the square of the log.
    def thanked
      thanks = Notifications::DeliveryLog.recorded(template: ConfirmAttendance::THANKS_TEMPLATE)
      key = Arel::Nodes::NamedFunction.new("format", [ Arel::Nodes.build_quoted(ConfirmAttendance::THANKS_KEY),
                                                        ReminderDispatch.arel_table[:appointment_id] ])

      thanks.where(company_id: @company.id).where(Notifications::DeliveryLog.key_column.eq(key)).arel.exists
    end
  end
end
