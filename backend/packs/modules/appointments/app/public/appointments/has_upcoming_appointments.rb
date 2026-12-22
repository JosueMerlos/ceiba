module Appointments
  # A professional or resource that still has appointments to happen cannot be archived: archiving would leave those customers
  # booked with someone (or something) the agenda no longer offers. It carries what the client needs to explain and act on it
  # (how many, when and where the next one is), never who the customers are.
  class HasUpcomingAppointments < StandardError
    attr_reader :upcoming_count, :next_starts_at, :next_branch_id

    def initialize(upcoming_count:, next_starts_at:, next_branch_id:)
      @upcoming_count = upcoming_count
      @next_starts_at = next_starts_at
      @next_branch_id = next_branch_id
      super("there are upcoming appointments")
    end
  end
end
