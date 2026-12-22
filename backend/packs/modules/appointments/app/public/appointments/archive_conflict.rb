module Appointments
  # Archiving crossed a booking of the same professional or resource and the database broke the tie with a deadlock: nothing
  # was archived and trying again settles it.
  class ArchiveConflict < StandardError
    def initialize(message = "archiving crossed a booking in flight") = super
  end
end
