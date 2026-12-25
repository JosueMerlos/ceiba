module Appointments
  module Availability
    # When an owner can take work: what is open minus their absences and what already occupies them.
    module FreeTime
      def self.call(open, owner) = open.subtract(IntervalSet.new(owner[:time_offs])).subtract(IntervalSet.new(owner[:busy]))
    end
  end
end
