module Appointments
  # Fields match components.schemas.TimeOff EXACTLY: the interval is UTC.
  class TimeOffSerializer < Api::Serializer
    attributes :id, :professional_id, :resource_id, starts_at: :iso8601, ends_at: :iso8601, created_at: :iso8601

    # Free text about a person: it can speak of their health.
    attribute(:reason) { |time_off| time_off.reason unless TimeOffSerializer.masks_pii? }
  end
end
