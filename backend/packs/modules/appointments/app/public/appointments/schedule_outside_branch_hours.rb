module Appointments
  # Weekly slots of a professional or a resource that the branch's own hours do not cover. Each error names the slot by its
  # index in the request and carries its weekday and hours, so the message can say which day and which range.
  class ScheduleOutsideBranchHours < FieldErrors; end
end
