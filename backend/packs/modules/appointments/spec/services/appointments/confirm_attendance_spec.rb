require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe Appointments::ConfirmAttendance do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:, time_zone: "America/Managua") }
  let(:customer) { create_in(organization, :customer, company:, full_name: "Mariela Pérez", phone_e164: "+50588001234") }
  # Thursday 10 Dec 2026, 15:00 in Managua; the reply arrives the day before.
  let(:starts_at) { Time.utc(2026, 12, 10, 21) }
  let(:appointment) do
    create_in(organization, :appointment, branch:, customer:, professional: create_in(organization, :professional, company:), starts_at:, ends_at: starts_at + 30.minutes)
  end
  let(:dispatch) do
    create_in(organization, :reminder_dispatch, appointment:, kind: "reminder:24h", idempotency_key: Appointments::ReminderDispatch.key_for(appointment.id, "reminder:24h"))
  end

  around { |example| travel_to(Time.utc(2026, 12, 9, 21, 5)) { with_tenant(organization) { example.run } } }

  before do
    Modules::Enable.call(company:, key: "appointments")
    Notifications::Consent.grant(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry")
  end

  def reply!(template_key: "appointment_reminder", idempotency_key: dispatch.idempotency_key, reply: "confirm_attendance")
    Events.publish("platform.notification_reply_received.v1", delivery_id: SecureRandom.uuid, company_id: company.id, customer_id: customer.id,
                                                              template_key:, idempotency_key:, reply:)
    deliver_replies
  end

  def deliver_replies
    Events::OutboxEvent.where(name: "platform.notification_reply_received.v1").find_each do |event|
      Events::DeliverJob.new.perform(event.id, "appointments.attendance_confirmation")
    end
  end

  def thanks = Notifications::Delivery.where(template_key: "appointment_attendance_confirmed")
  def confirmed_events = Events::OutboxEvent.where(name: "appointments.appointment_confirmed.v1")

  it "confirma la cita, publica appointment_confirmed y pide un agradecimiento por WhatsApp", :aggregate_failures do
    reply!

    expect(appointment.reload.status).to eq("confirmed")
    expect(confirmed_events.sole.payload).to include("appointment_id" => appointment.id, "from_status" => "scheduled")
    expect(thanks.pluck(:channel, :idempotency_key)).to eq([ [ "whatsapp", "appointment:#{appointment.id}:attendance_thanks" ] ])
    expect(thanks.sole.data).to include("day_label" => "mañana")
  end

  it "el mismo botón pulsado dos veces no da un segundo agradecimiento ni falla", :aggregate_failures do
    reply!
    reply!

    expect(thanks.count).to eq(1)
    expect(confirmed_events.count).to eq(1)
  end

  it "una cita que el personal ya confirmó no cambia, pero el cliente recibe el agradecimiento", :aggregate_failures do
    Appointments::Transition.call(appointment:, action: :confirm, actor: nil)
    reply!

    expect(confirmed_events.count).to eq(1)
    expect(thanks.count).to eq(1)
  end

  it "una cita cancelada no se confirma ni agradece", :aggregate_failures do
    Appointments::Cancel.call(appointment:, cancelled_by: "staff", reason: "customer_request")
    reply!

    expect(appointment.reload.status).to eq("cancelled")
    expect(thanks.count).to eq(0)
  end

  it "una cita que ya empezó no se confirma" do
    travel_to(starts_at + 1.minute) { reply! }

    expect([ appointment.reload.status, thanks.count ]).to eq([ "scheduled", 0 ])
  end

  it "una respuesta a una entrega que no es un recordatorio de citas no hace nada" do
    reply!(template_key: "appointment_confirmation")

    expect([ appointment.reload.status, thanks.count ]).to eq([ "scheduled", 0 ])
  end

  it "una clave que no corresponde a ningún despacho no hace nada" do
    reply!(idempotency_key: "appointment:#{SecureRandom.uuid}:reminder:24h")

    expect([ appointment.reload.status, thanks.count ]).to eq([ "scheduled", 0 ])
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
