module Appointments
  module Summary
    # What is left of today at one branch, on its own wall clock: the appointments and the free gaps of the afternoon.
    class Today
      Result = Data.define(:appointments, :to_confirm, :free_gaps)
      AFTERNOON_STARTS_AT = 12

      def self.call(company:, branch:, now: Time.current) = new(company:, branch:, now:).call

      def initialize(company:, branch:, now:)
        @company = company
        @branch = branch
        @now = now.in_time_zone(branch.time_zone)
        @date = @now.to_date
        @day = @date.in_time_zone(branch.time_zone).utc...(@date + 1).in_time_zone(branch.time_zone).utc
      end

      def call
        appointments, to_confirm = Scope.appointments(company: @company, branch_ids: [ @branch.id ], range: @day).pick(
          Arel.sql(Appointment.sanitize_sql([ "COUNT(*) FILTER (WHERE status NOT IN (?))", Appointment::RELEASING_STATUSES ])),
          Arel.sql(Appointment.sanitize_sql([ "COUNT(*) FILTER (WHERE status = ?)", "scheduled" ]))
        )
        Result.new(appointments:, to_confirm:, free_gaps:)
      end

      private

      # A gap is a continuous free stretch of one professional where at least one booking step fits.
      def free_gaps
        return 0 unless @branch.status == "active"

        from = [ next_step_boundary, @now.change(hour: AFTERNOON_STARTS_AT, min: 0, sec: 0) ].max
        branch_slots, people = occupancy
        branch_open = expand(branch_slots)
        people.sum do |person|
          open = branch_open.intersect(expand(person[:slots]))
          Availability::FreeTime.call(open, person).intervals.count { it.ends_at - [ it.starts_at, from ].max >= step.minutes }
        end
      end

      def step
        @step ||= Modules.settings_for(:appointments, company: @company, branch: @branch).fetch("slot_step_minutes")
      end

      def next_step_boundary
        midnight = @now.beginning_of_day
        midnight + ((@now - midnight) / step.minutes).ceil * step.minutes
      end

      def loader
        @loader ||= Availability::OccupancyLoader.new(company: @company, branch: @branch, range_from: @day.begin, range_to: @day.end)
      end

      # [ the branch's weekly hours, its active professionals with their hours, absences and appointments ]
      def occupancy
        ids = Professional.active.assigned_to(@branch).order(:id).pluck(:id)
        weekly = loader.weekly_slots(ids, [])
        people = loader.owners(ids, weekly[:professional], loader.time_offs(:professional_id, ids),
                               loader.busy_appointments(:professional_id, ids))
        [ weekly.fetch(:branch), people ]
      end

      def expand(slots) = Availability::WeeklyExpander.call(slots:, time_zone: @branch.time_zone, from_date: @date, to_date: @date)
    end
  end
end
