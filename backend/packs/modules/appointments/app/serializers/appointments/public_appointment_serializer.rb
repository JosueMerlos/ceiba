module Appointments
  # Fields match components.schemas.PublicAppointment EXACTLY: what the booking page shows after booking. Nothing about the
  # customer goes out, neither the record nor what the visitor typed, so the answer is the same whether the phone was known.
  # Expects the appointment with `services_snapshot` loaded and the `branch`, `professional` and `service_names` params.
  class PublicAppointmentSerializer < Api::Serializer
    attributes :id
    attribute(:starts_at) { |appointment| appointment.starts_at.utc.iso8601 }
    attribute(:ends_at) { |appointment| appointment.ends_at.utc.iso8601 }
    attribute(:branch) { params[:branch].then { { id: it.id, name: it.name, address: it.address } } }
    attribute(:professional) { params[:professional].then { { id: it.id, display_name: it.display_name } } }

    attribute :services do |appointment|
      appointment.services_snapshot.map do |line|
        { id: line.service_id, name: params[:service_names].fetch(line.service_id), duration_minutes: line.duration_minutes, price_minor: line.price_minor }
      end
    end

    attribute :total do |appointment|
      lines = appointment.services_snapshot
      { amount_minor: lines.sum(&:price_minor), currency: lines.first.currency }
    end
  end
end
