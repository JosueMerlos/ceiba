module Appointments
  # Fields match components.schemas.ManagedAppointment EXACTLY. Serializes a ManagedView::View: of the customer, only the masked
  # contact hint of the reminders goes out, and only when the view carries them.
  class ManagedAppointmentSerializer < Api::Serializer
    attribute(:id) { |view| view.appointment.id }
    attribute(:status) { |view| view.appointment.status }
    attribute(:starts_at) { |view| view.appointment.starts_at.utc.iso8601 }
    attribute(:ends_at) { |view| view.appointment.ends_at.utc.iso8601 }
    attribute(:branch) do |view|
      view.branch.then { { id: it.id, name: it.name, address: it.address, phone_e164: it.phone_e164, time_zone: it.time_zone } }
    end
    attribute(:professional) { |view| view.professional.then { { id: it.id, display_name: it.display_name } } }

    attribute :services do |view|
      view.appointment.services_snapshot.map do |line|
        { id: line.service_id, name: view.service_names.fetch(line.service_id), duration_minutes: line.duration_minutes, price_minor: line.price_minor }
      end
    end

    attribute :total do |view|
      lines = view.appointment.services_snapshot
      { amount_minor: lines.sum(&:price_minor), currency: lines.first.currency }
    end

    attribute(:cancellation_window_hours, &:window_hours)
    attribute(:changeable_until) { |view| view.changeable_until.utc.iso8601 }
    attributes :can_cancel, :can_reschedule
    attribute(:reminders) { |view| view.reminders&.to_h }
  end
end
