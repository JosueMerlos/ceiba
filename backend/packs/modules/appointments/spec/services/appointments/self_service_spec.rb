require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe Appointments::SelfService do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:) }
  let(:service) { create_in(organization, :service, company:, duration_minutes: 30, price_minor: 20_000) }
  let(:professional) { create_in(organization, :professional, company:) }
  let(:customer) { create_in(organization, :customer, company:, phone_e164: "+50588772210", email: "mariela@correo.com") }
  let(:appointment) { book }
  let(:token) { link_for(appointment) }

  # Monday 16 Nov 2026, 10:00 in Managua (UTC-6) = 16:00Z; the branch opens 09:00-13:00.
  def starts_at = Time.utc(2026, 11, 16, 16)
  def now = Time.utc(2026, 11, 1)

  around { |example| with_tenant(organization) { example.run } }

  before do
    Modules::Enable.call(company:, key: "appointments")
    create(:weekly_schedule, branch:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
    create(:professional_branch_assignment, professional:, branch:)
    create(:professional_service, professional:, service:)
    create(:weekly_schedule, branch:, professional:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
  end

  def book(at: starts_at, source: "public_booking", **options)
    travel_to(now - 1.day) do
      Appointments::Book.call(company:, branch:, customer_id: customer.id, services: [ service ], source:, starts_at: at,
                              professional: Appointments::Availability::ProfessionalChoice.of(professional), now: Time.current, **options)
    end
  end

  def link_for(target, origin: "message")
    Appointments::PublicToken.find_by!(token_digest: OpenSSL::Digest::SHA256.hexdigest(Appointments::ManageLink.issue!(appointment: target, origin:, now:)))
  end

  def window_hours(hours) = Modules::UpdateSettings.call(company:, key: "appointments", settings: { "cancellation_window_hours" => hours })

  def invalid_link
    yield
    raise "expected ManageLink::Invalid"
  rescue Appointments::ManageLink::Invalid => error
    error
  end

  describe ".cancel" do
    it "dentro de la ventana: cancelada por el cliente a petición suya, auditada por el enlace, que queda usado", :aggregate_failures do
      described_class.cancel(token:, now:)

      expect(appointment.reload).to have_attributes(status: "cancelled", cancelled_by: "customer", cancellation_reason: "customer_request")
      expect(Audit::Event.where(action: "appointments.appointment.cancelled").sole).to have_attributes(actor_type: "public_token", actor_id: token.id)
      expect(token.reload.used_at).to eq(now)
      expect(Appointments::ManageLink.usable?(token, now:)).to be(false)
    end

    it "con la cita a 2 h y una ventana de 4 h: fuera de la ventana, la cita sigue y el enlace también", :aggregate_failures do
      window_hours(4)
      two_hours_before = starts_at - 2.hours

      expect { described_class.cancel(token:, now: two_hours_before) }.to raise_error(described_class::OutsideWindow)
      expect(appointment.reload.status).to eq("scheduled")
      expect(Appointments::ManageLink.usable?(token.reload, now: two_hours_before)).to be(true)
    end

    it "justo al cerrar la ventana todavía se puede; un minuto después ya no", :aggregate_failures do
      window_hours(4)

      expect { described_class.cancel(token: link_for(appointment), now: starts_at - 4.hours + 1.minute) }.to raise_error(described_class::OutsideWindow)
      described_class.cancel(token:, now: starts_at - 4.hours)
      expect(appointment.reload.status).to eq("cancelled")
    end

    it "con la ventana en 0 se puede cancelar hasta el inicio" do
      window_hours(0)

      described_class.cancel(token:, now: starts_at - 1.minute)

      expect(appointment.reload.status).to eq("cancelled")
    end

    it "un enlace usado, o de una cita ya cancelada por el panel, no sirve", :aggregate_failures do
      described_class.cancel(token:, now:)
      expect(invalid_link { described_class.cancel(token: token.reload, now:) }).to be_a(Appointments::ManageLink::Invalid)

      other = book(at: starts_at + 1.hour)
      other_link = link_for(other)
      Appointments::Cancel.call(appointment: other, reason: "business_decision", cancelled_by: "staff", now:)
      expect(invalid_link { described_class.cancel(token: other_link.reload, now:) }).to be_a(Appointments::ManageLink::Invalid)
    end
  end

  describe ".reschedule" do
    let(:new_start) { starts_at + 1.hour }

    def reschedule(professional_id: professional.id, link: token, at: new_start)
      described_class.reschedule(token: link, starts_at: at, professional_id:, now:)
    end

    it "mueve la cita por el canal público con el precio citado, firmada por el enlace", :aggregate_failures do
      result = reschedule

      moved = result.appointment.reload
      expect(appointment.reload.status).to eq("rescheduled")
      expect(moved).to have_attributes(status: "scheduled", starts_at: new_start, source: "public_booking", rescheduled_from_id: appointment.id,
                                       created_by_type: "public_token", created_by_id: token.id)
      expect(moved.services_snapshot.map(&:price_minor)).to eq([ 20_000 ])
      expect(token.reload.used_at).to eq(now)
    end

    it "la cita nueva hereda si la confirmación podía ir al correo y recibe un enlace nuevo del mismo origen", :aggregate_failures do
      Appointments::ReminderDispatch.record_confirmation!(appointment, email_given: true)

      result = reschedule

      dispatch = Appointments::ReminderDispatch.find_by!(appointment_id: result.appointment.id, kind: "confirmation")
      expect(dispatch.email_given).to be(true)
      fresh = Appointments::ManageLink.resolve(company:, token: result.token)
      expect([ fresh.appointment_id, fresh.origin ]).to eq([ result.appointment.id, "message" ])
    end

    it "una cita creada en el panel (sin confirmación) pasa a la reserva pública y su confirmación no usa el correo", :aggregate_failures do
      from_panel = book(at: starts_at + 2.hours, source: "panel")

      result = reschedule(link: link_for(from_panel), at: starts_at - 1.hour)

      expect(result.appointment.source).to eq("public_booking")
      expect(Appointments::ReminderDispatch.find_by!(appointment_id: result.appointment.id, kind: "confirmation").email_given).to be(false)
    end

    it "los demás enlaces de la cita original quedan revocados" do
      sibling = link_for(appointment, origin: "booking")

      reschedule

      expect(sibling.reload.revoked_at).to eq(now)
    end

    it "a una hora tomada: SlotUnavailable, la original intacta y su enlace vivo", :aggregate_failures do
      other_customer = create(:customer, company:, phone_e164: "+50557001122")
      travel_to(now - 1.day) do
        Appointments::Book.call(company:, branch:, customer_id: other_customer.id, services: [ service ], source: "panel", starts_at: new_start,
                                professional: Appointments::Availability::ProfessionalChoice.of(professional), now: Time.current)
      end

      expect { reschedule }.to raise_error(Appointments::SlotUnavailable)
      expect(appointment.reload.status).to eq("scheduled")
      expect(token.reload.used_at).to be_nil
    end

    it "con un profesional que no está asignado a la sucursal de la cita: enlace inválido" do
      stranger = create(:professional, company:)

      expect(invalid_link { reschedule(professional_id: stranger.id) }).to be_a(Appointments::ManageLink::Invalid)
    end

    it "fuera de la ventana no se puede reprogramar" do
      window_hours(4)

      expect { described_class.reschedule(token:, starts_at: new_start, professional_id: professional.id, now: starts_at - 3.hours) }
        .to raise_error(described_class::OutsideWindow)
    end
  end

  describe ".set_reminder" do
    let(:evidence) { { ip: "203.0.113.9", user_agent: "Mozilla" } }

    def consents = Notifications::Consent.history(company:, customer: customer.id)

    it "retirar WhatsApp revoca el consentimiento con el enlace como evidencia, sin gastar el enlace", :aggregate_failures do
      Notifications::Consent.grant(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp", source: "public_booking")

      described_class.set_reminder(token:, channel: "whatsapp", enabled: false, evidence:, now:)

      revoked = Notifications::CustomerConsent.find_by!(customer_id: customer.id, channel: "whatsapp")
      expect(revoked).to have_attributes(revoke_source: "self_service", revoke_evidence: { "actor_id" => token.id, "ip" => "203.0.113.9", "user_agent" => "Mozilla" })
      expect(token.reload.used_at).to be_nil
    end

    it "vuelve a activar un canal que retiró el staff, como consentimiento nuevo self_service" do
      Notifications::Consent.grant(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry")
      Notifications::Consent.revoke(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry")

      described_class.set_reminder(token:, channel: "whatsapp", enabled: true, evidence:, now:)

      expect(consents.first.to_h).to include(source: "self_service", channel: "whatsapp", revoked_at: nil)
    end

    it "no activa el correo de un cliente sin correo" do
      customer.update_columns(email: nil)

      expect { described_class.set_reminder(token:, channel: "email", enabled: true, evidence:, now:) }.to raise_error(ActiveRecord::RecordInvalid)
    end

    it "un enlace de la respuesta de la reserva no toca los recordatorios", :aggregate_failures do
      booking_link = link_for(appointment, origin: "booking")

      expect(invalid_link { described_class.set_reminder(token: booking_link, channel: "whatsapp", enabled: true, evidence:, now:) })
        .to be_a(Appointments::ManageLink::Invalid)
      expect(consents).to be_empty
    end

    it "un canal desconocido es un error del llamador" do
      expect { described_class.set_reminder(token:, channel: "sms", enabled: true, evidence:, now:) }.to raise_error(ArgumentError)
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
