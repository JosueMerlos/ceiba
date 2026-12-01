module Appointments
  # A customer's figures at a branch, in ONE aggregate query over the same rows the history lists, so the four can never
  # disagree with each other or with the history. `rescheduled` is left out of `total` because the new appointment already
  # counts; `last_visit_at` is the most recent attended one; `upcoming` and `past` split `total` by the model's one rule at the
  # same `now`. Must run inside a tenant context.
  class CustomerStats
    Figures = Data.define(:total, :attended, :no_show, :last_visit_at, :upcoming, :past)

    def self.call(branch:, customer_id:, now: Time.current)
      counted = Appointment.sanitize_sql([ "status <> ?", "rescheduled" ])
      attended = Appointment.sanitize_sql([ "status IN (?)", Appointment::ATTENDED_STATUSES ])
      no_show = Appointment.sanitize_sql([ "status = ?", "no_show" ])
      row = Appointment.of_customer_at(branch, customer_id).pick(
        Arel.sql("COUNT(*) FILTER (WHERE #{counted})"),
        Arel.sql("COUNT(*) FILTER (WHERE #{attended})"),
        Arel.sql("COUNT(*) FILTER (WHERE #{no_show})"),
        Arel.sql("MAX(starts_at) FILTER (WHERE #{attended})"),
        Arel.sql("COUNT(*) FILTER (WHERE #{Appointment.upcoming_condition(now)})"),
        Arel.sql("COUNT(*) FILTER (WHERE #{Appointment.past_condition(now)})")
      )
      Figures.new(*row)
    end
  end
end
