module Appointments
  module Staff
    # How an owner's weekly slots sit against the branch's own hours, weekday by weekday in wall-clock minutes. A slot fits only
    # when the branch is open for all of it; contiguous branch slots count as one opening, a gap (lunch) does not.
    module BranchFit
      Split = Data.define(:effective, :branch_closed)

      module_function

      # Indexes of the slots the branch does not fully cover.
      def outside(slots, branch_slots)
        open = by_weekday(branch_slots)
        slots.each_index.reject { |index| fits?(slots[index], open) }
      end

      # Each slot cut into what the branch covers and what it keeps closed, sorted by weekday and start.
      def split(slots, branch_slots)
        open = by_weekday(branch_slots)
        own = by_weekday(slots)
        Split.new(
          effective: spans(own) { |weekday, set| set.intersect(open.fetch(weekday, EMPTY)) },
          branch_closed: spans(own) { |weekday, set| set.subtract(open.fetch(weekday, EMPTY)) }
        )
      end

      # The branch's own weekly hours, the yardstick of every other owner in it.
      def branch_hours(company_id:, branch_id:) = WeeklySchedule.where(company_id:, branch_id:, owner_type: "branch").map { of(it) }

      # A slot as the API writes one: weekday and wall-clock "HH:MM".
      def clocks(slot) = { weekday: slot.weekday, starts_at_local: clock(slot.starts_minute), ends_at_local: clock(slot.ends_minute) }

      def of(row)
        Availability::WeeklySlot.new(weekday: row.weekday, starts_minute: minute(row.starts_at_local), ends_minute: minute(row.ends_at_local))
      end

      EMPTY = Availability::IntervalSet.new
      private_constant :EMPTY

      def fits?(slot, open) = open.fetch(slot.weekday, EMPTY).cover?(interval(slot))
      private_class_method :fits?

      def by_weekday(slots)
        slots.group_by(&:weekday).transform_values { |list| Availability::IntervalSet.new(list.map { interval(it) }) }
      end
      private_class_method :by_weekday

      def spans(own)
        own.keys.sort.flat_map do |weekday|
          yield(weekday, own.fetch(weekday)).intervals.map do |part|
            Availability::WeeklySlot.new(weekday:, starts_minute: part.starts_at, ends_minute: part.ends_at)
          end
        end
      end
      private_class_method :spans

      def interval(slot) = Availability::Interval.new(starts_at: slot.starts_minute, ends_at: slot.ends_minute)
      private_class_method :interval

      def minute(time) = time.hour * 60 + time.min
      private_class_method :minute

      def clock(minute) = format("%02d:%02d", *minute.divmod(60))
      private_class_method :clock
    end
  end
end
