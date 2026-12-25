module Appointments
  module Summary
    # How appointments are counted, shared by every report so that none has its own definition of a no-show.
    module AppointmentCounts
      module_function

      # [attended, no-shows]: together, the appointments that are over.
      def outcomes = [ where_status("completed"), where_status("no_show") ]

      def count_where(condition) = Arel.star.count.filter(condition)

      def where_status(status) = count_where(Appointment.arel_table[:status].eq(status))
      private_class_method :where_status
    end
  end
end
