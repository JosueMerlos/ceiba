module Appointments
  module Summary
    # The four headline figures of one stretch of time at a set of branches. Counts and revenue are separate aggregates: joining
    # the service lines would multiply the appointments. Must run inside a tenant context.
    class Figures
      Money = Data.define(:amount_minor, :currency)
      Result = Data.define(:attended, :no_shows, :no_show_rate, :bookings, :online_bookings, :online_rate, :revenue)

      def self.call(branch_ids:, company:, range:) = new(Scope.appointments(company:, branch_ids:, range:), company).call

      def initialize(appointments, company)
        @appointments = appointments
        @company = company
      end

      def call
        booking = Appointment.booking_condition
        attended, no_shows, bookings, online = @appointments.pick(
          count_where(status_condition("completed")),
          count_where(status_condition("no_show")),
          count_where(booking),
          count_where(booking.and(Appointment.booked_online_condition))
        )
        Result.new(attended:, no_shows:, no_show_rate: rate(no_shows, attended + no_shows, 1), bookings:, online_bookings: online,
                   online_rate: rate(online, bookings, 0), revenue: Money.new(amount_minor: revenue, currency: @company.currency))
      end

      private

      def status_condition(status) = Appointment.arel_table[:status].eq(status)

      def count_where(condition) = Arel.star.count.filter(condition)

      # The price copied onto the appointment when it was booked.
      def revenue
        AppointmentService.where(company_id: @company.id, appointment_id: @appointments.where(status: "completed").select(:id))
                          .sum(:price_minor)
      end

      # nil when there is nothing to divide by: "no data" is not 0 %.
      def rate(part, whole, decimals)
        return if whole.zero?

        value = (part * 100.0 / whole).round(decimals)
        decimals.zero? ? value.to_i : value
      end
    end
  end
end
