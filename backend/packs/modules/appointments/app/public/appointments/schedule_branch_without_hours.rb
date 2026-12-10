module Appointments
  # A professional's or resource's hours cannot be measured against a branch that has none yet: one error for the whole
  # request, since every slot would otherwise read as outside.
  class ScheduleBranchWithoutHours < StandardError; end
end
