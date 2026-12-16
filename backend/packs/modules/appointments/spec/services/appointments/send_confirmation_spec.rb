require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe Appointments::SendConfirmation do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company, name: "Estética Rosa") }
  let(:branch) { create_in(organization, :branch, company:, name: "Sucursal Centro") }
  let(:service) { create_in(organization, :service, company:, name: "Corte de dama", duration_minutes: 30, price_minor: 20_000) }
  let(:professional) { create_in(organization, :professional, company:, display_name: "Rosa Martínez") }
  let(:choice) { Appointments::Availability::ProfessionalChoice.of(professional) }

  # Monday 16 Nov 2026, 10:00 in Managua (UTC-6) = 16:00Z; the booking is made on 1 Nov.
  def starts_at = Time.utc(2026, 11, 16, 16)
  def now = Time.utc(2026, 11, 1)

  around { |example| with_tenant(organization) { travel_to(now) { example.run } } }

  before do
    Modules::Enable.call(company:, key: "appointments")
    create(:weekly_schedule, branch:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
    create(:professional_branch_assignment, professional:, branch:)
    create(:professional_service, professional:, service:)
    create(:weekly_schedule, branch:, professional:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
    ActionMailer::Base.deliveries.clear
  end

  def visitor(**overrides) = { full_name: "Mariela Castro", phone: "88772210", email: "mariela@correo.com" }.merge(overrides)

  def book_publicly(customer: visitor, reminders: {})
    Appointments::PublicBooking.call(company:, branch:, services: [ service ], professional: choice, starts_at:, customer:, notes: nil,
                                     reminders:, now:)
  end

  def book_with(source:, customer:)
    Appointments::Book.call(company:, branch:, customer_id: customer.id, services: [ service ], professional: choice, starts_at:, source:, now:)
  end

  def booked_events = Events::OutboxEvent.where(name: "appointments.appointment_booked.v1")

  # Delivers the booked events to this subscriber and then the requested sends, as the relay would after the commit.
  def deliver_events(times: 1)
    booked_events.each { |event| times.times { Events::DeliverJob.new.perform(event.id, "appointments.booking_confirmation") } }
    Events::OutboxEvent.where(name: "platform.notification_requested.v1").find_each do |event|
      Events::DeliverJob.new.perform(event.id, "notifications.send")
    end
  end

  def confirmations = Notifications::Delivery.where(template_key: "appointment_confirmation").order(:channel).pluck(:channel, :status)

  it "criterio 7: sin ningún consentimiento, la reserva pública recibe UNA confirmación por WhatsApp y por el correo que dejó", :aggregate_failures do
    book_publicly
    deliver_events

    expect(confirmations).to eq([ %w[email sent], %w[whatsapp sent] ])
    expect(ActionMailer::Base.deliveries.sole).to have_attributes(to: [ "mariela@correo.com" ], subject: "Su cita quedó reservada: lunes 16 de noviembre, 10:00 a. m.")
  end

  it "criterio 7: y ningún recordatorio, aunque el escáner pase por su ventana" do
    appointment = book_publicly
    deliver_events
    Appointments::ScheduleReminders.call(company:, now: Time.utc(2026, 11, 15, 16))

    expect(Notifications::Delivery.where(template_key: "appointment_reminder", status: %w[pending sent]).count).to eq(0)
    expect(Appointments::ReminderDispatch.where(appointment_id: appointment.id).pluck(:kind)).to contain_exactly("confirmation", "reminder:24h")
  end

  describe "el enlace a Mi cita" do
    def links = Appointments::PublicToken.where(origin: "message")

    def link_in_email
      token = ActionMailer::Base.deliveries.last.text_part.body.decoded[%r{/c/#{company.slug}/manage/([A-Za-z0-9_-]{43})}, 1]
      Appointments::ManageLink.resolve(company:, token:)
    end

    it "la confirmación lleva un enlace nuevo de origen mensaje que abre esa cita", :aggregate_failures do
      appointment = book_publicly
      deliver_events

      expect(links.pluck(:appointment_id)).to eq([ appointment.id ])
      expect(link_in_email).to have_attributes(appointment_id: appointment.id, origin: "message")
      expect(Appointments::ManageLink.usable?(link_in_email, now:)).to be(true)
      expect(ActionMailer::Base.deliveries.last.text_part.body.decoded).to include("Ver o cambiar mi cita: http://example.com/c/#{company.slug}/manage/")
    end

    it "reprogramar desde el enlace confirma la cita nueva, con otro enlace, por WhatsApp y por el correo que dejó", :aggregate_failures do
      original = book_publicly
      deliver_events
      used = links.sole
      ActionMailer::Base.deliveries.clear

      moved = Appointments::SelfService.reschedule(token: used, starts_at: starts_at + 1.hour, professional_id: professional.id, now:).appointment
      deliver_events

      expect(Notifications::Delivery.where(template_key: "appointment_confirmation").group(:channel).count).to eq("email" => 2, "whatsapp" => 2)
      expect(link_in_email).to have_attributes(appointment_id: moved.id, origin: "message")
      expect(link_in_email.id).not_to eq(used.id)
      expect(original.reload.status).to eq("rescheduled")
    end
  end

  it "el evento entregado dos veces no duplica la confirmación", :aggregate_failures do
    book_publicly
    deliver_events(times: 2)

    expect(confirmations).to eq([ %w[email sent], %w[whatsapp sent] ])
    expect(Appointments::ReminderDispatch.where(kind: "confirmation").count).to eq(1)
  end

  it "sin correo escrito, solo WhatsApp" do
    book_publicly(customer: visitor(email: nil))
    deliver_events

    expect(confirmations).to eq([ %w[whatsapp sent] ])
  end

  it "decisión 6: un teléfono ya registrado con OTRO correo no hace llegar la confirmación al correo guardado", :aggregate_failures do
    create(:customer, company:, phone_e164: "+50588772210", email: "duena@correo.com")
    book_publicly(customer: visitor(email: "otra@correo.com"))
    deliver_events

    expect(confirmations).to eq([ %w[whatsapp sent] ])
    expect(ActionMailer::Base.deliveries).to be_empty
  end

  it "decisión 6: el mismo correo con otras mayúsculas sí cuenta como escrito por el visitante" do
    create(:customer, company:, phone_e164: "+50588772210", email: "mariela@correo.com")
    book_publicly(customer: visitor(email: "Mariela@Correo.com"))
    deliver_events

    expect(confirmations).to eq([ %w[email sent], %w[whatsapp sent] ])
  end

  it "una cita con origen public_booking creada sin la reserva pública confirma solo por WhatsApp (nadie escribió un correo)" do
    book_with(source: "public_booking", customer: create(:customer, company:, email: "guardado@correo.com"))
    deliver_events

    expect(confirmations).to eq([ %w[whatsapp sent] ])
  end

  it "una cita agendada por el personal no recibe confirmación" do
    book_with(source: "panel", customer: create(:customer, company:))
    deliver_events

    expect(confirmations).to be_empty
  end

  it "una reserva cancelada antes de que salga la confirmación no la recibe" do
    appointment = book_publicly
    Appointments::Cancel.call(appointment:, cancelled_by: "customer", reason: "customer_request", now:)
    deliver_events

    expect(confirmations.map(&:last).uniq).to eq([ "skipped_obsolete" ])
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
