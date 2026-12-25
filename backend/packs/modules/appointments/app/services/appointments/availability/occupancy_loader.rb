module Appointments
  module Availability
    # Weekly hours, absences and blocking appointments of the professionals and resources of ONE branch within a UTC range: the
    # inputs of "when is someone free", shared by availability and the summary. Each method is one query. Must run inside a
    # tenant context.
    class OccupancyLoader
      def initialize(company:, branch:, range_from:, range_to:)
        @company = company
        @branch = branch
        @range_from = range_from
        @range_to = range_to
      end

      # Branch hours plus the hours of each professional and resource at this branch, as
      # { branch: [WeeklySlot], professional: { id => [WeeklySlot] }, resource: { id => [WeeklySlot] } }.
      def weekly_slots(professional_ids, resource_ids)
        scope = WeeklySchedule.where(company_id: @company.id, branch_id: @branch.id)
        rows = scope.where(owner_type: "branch").or(scope.where(professional_id: professional_ids)).or(scope.where(resource_id: resource_ids))
                    .pluck(:owner_type, :professional_id, :resource_id, :weekday, :starts_at_local, :ends_at_local)
        grouped = { branch: [], professional: Hash.new { |h, k| h[k] = [] }, resource: Hash.new { |h, k| h[k] = [] } }
        rows.each do |owner_type, professional_id, resource_id, weekday, from, to|
          value = WeeklySlot.new(weekday:, starts_minute: minutes(from), ends_minute: minutes(to))
          owner_type == "branch" ? grouped[:branch] << value : grouped.fetch(owner_type.to_sym)[professional_id || resource_id] << value
        end
        grouped
      end

      # The `company_id` filters are defense in depth for non-HTTP callers; the composite FKs already prevent cross-company rows.
      # The absence belongs to the person or the resource, so it counts in every branch. { owner id => [Interval] }.
      def time_offs(column, ids)
        return {} if ids.empty?

        rows = TimeOff.where(company_id: @company.id, column => ids).overlapping(@range_from, @range_to).pluck(column, :starts_at, :ends_at)
        rows.group_by(&:first).transform_values { |own| intervals(own.map { |_, from, to| [ from, to ] }) }
      end

      # Blocking appointments of the owners (professionals or resources). One agenda per person: appointments in any branch occupy
      # the professional. Rows of [owner id, blocks_from, blocks_to, starts_at], grouped by owner id.
      def busy_appointments(column, ids)
        return {} if ids.empty?

        Appointment.blocking.where(company_id: @company.id, column => ids).overlapping(@range_from, @range_to)
                   .pluck(column, :blocks_from, :blocks_to, :starts_at).group_by(&:first)
      end

      def owners(ids, weekly, time_offs, busy)
        ids.map do |id|
          own_busy = busy.fetch(id, []).map { |_, from, to, _| [ from, to ] }
          { id:, slots: weekly.to_h.fetch(id, []), time_offs: time_offs.fetch(id, []), busy: intervals(own_busy) }
        end
      end

      private

      # `time` columns come back as a Time on a dummy date; only the wall-clock minute of the day matters.
      def minutes(time) = (time.hour.hours + time.min.minutes).in_minutes.to_i

      # A row whose interval is empty or inverted occupies nothing.
      def intervals(rows) = rows.filter_map { |from, to| Interval.new(starts_at: from, ends_at: to) if from < to }
    end
  end
end
