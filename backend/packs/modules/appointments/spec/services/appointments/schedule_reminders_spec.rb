require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe Appointments::ScheduleReminders do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company, name: "Estética Rosa") }
  let(:branch) { create_in(organization, :branch, company:, name: "Sucursal Centro", time_zone: "America/Managua") }
  let(:professional) { create_in(organization, :professional, company:, display_name: "Rosa Martínez") }
  let(:customer) { create_in(organization, :customer, company:, full_name: "Mariela Pérez", email: "mariela@correo.com") }
  # Thursday 10 Dec 2026, 15:00 in Managua (UTC-6) = 21:00Z; booked well before.
  let(:starts_at) { Time.utc(2026, 12, 10, 21) }
  let(:booked_on) { Time.utc(2026, 12, 1, 12) }

  around { |example| with_tenant(organization) { example.run } }

  before do
    Modules::Enable.call(company:, key: "appointments")
    ActionMailer::Base.deliveries.clear
  end

  def book(at: starts_at, who: customer, status: "scheduled", **attributes)
    travel_to(booked_on) do
      create(:appointment, professional:, branch:, customer: who, starts_at: at, ends_at: at + 30.minutes, status:, **attributes).tap do |appointment|
        create(:appointment_service, appointment:, service: create(:service, company:, name: "Corte de dama"))
      end
    end
  end

  def grant(channel, who: customer)
    Notifications::Consent.grant(company:, customer: who.id, purpose: "appointment_reminders", channel:, source: "staff_entry")
  end

  def scan(at) = travel_to(at) { described_class.call(company:, now: Time.current) }

  def dispatches = Appointments::ReminderDispatch.order(:created_at).pluck(:appointment_id, :kind)
  def reminders = Notifications::Delivery.where(template_key: "appointment_reminder")
  def pending = reminders.where(status: "pending").pluck(:channel, :idempotency_key)

  def drain
    Events::OutboxEvent.where(name: "platform.notification_requested.v1").find_each do |event|
      Events::DeliverJob.new.perform(event.id, "notifications.send")
    end
  end

  describe "criterio 1: la ventana de 24 h, ± 5 min" do
    let!(:appointment) { book }

    before { grant("whatsapp") }

    it "a las 14:55, 15:00 y 15:05 del día anterior pide exactamente un recordatorio 24h por WhatsApp", :aggregate_failures do
      [ Time.utc(2026, 12, 9, 20, 55), Time.utc(2026, 12, 9, 21), Time.utc(2026, 12, 9, 21, 5) ].each { scan(it) }

      expect(dispatches).to eq([ [ appointment.id, "reminder:24h" ] ])
      expect(pending).to eq([ [ "whatsapp", "appointment:#{appointment.id}:reminder:24h" ] ])
    end

    it "cada recordatorio lleva un enlace nuevo a Mi cita, también como baja; repetir el escaneo no emite otro", :aggregate_failures do
      scan(Time.utc(2026, 12, 9, 21))
      scan(Time.utc(2026, 12, 9, 21, 2))

      link = Appointments::PublicToken.sole
      data = reminders.sole.data
      expect([ link.appointment_id, link.origin ]).to eq([ appointment.id, "message" ])
      expect(data["action"]["url"]).to match(%r{/c/#{company.slug}/manage/[A-Za-z0-9_-]{43}\z})
      expect(data["unsubscribe_url"]).to eq(data["action"]["url"])
      expect(OpenSSL::Digest::SHA256.hexdigest(data["action"]["url"].split("/").last)).to eq(link.token_digest)
    end

    it "a las 14:54 y a las 15:06 del día anterior no pide nada" do
      [ Time.utc(2026, 12, 9, 20, 54), Time.utc(2026, 12, 9, 21, 6) ].each { scan(it) }

      expect(dispatches).to be_empty
    end

    it "el de 2 h sale a las 13:00 del mismo día, aparte del de 24 h" do
      scan(Time.utc(2026, 12, 9, 21))
      scan(Time.utc(2026, 12, 10, 19))

      expect(dispatches.map(&:last)).to eq(%w[reminder:24h reminder:2h])
    end

    it "sigue los settings de la empresa: sin recordatorios configurados no pide nada" do
      Modules::UpdateSettings.call(company:, key: "appointments", settings: { "reminders" => [] })
      scan(Time.utc(2026, 12, 9, 21))

      expect(dispatches).to be_empty
    end

    it "con el módulo de citas apagado no pide nada" do
      Modules::Disable.call(company:, key: "appointments")

      expect { scan(Time.utc(2026, 12, 9, 21)) }.to raise_error(Modules::NotEnabled)
    end
  end

  describe "criterio 2: cita reprogramada después del recordatorio de 24 h" do
    it "la original no recibe el de 2 h y la nueva recibe los suyos", :aggregate_failures do
      grant("whatsapp")
      original = book
      scan(Time.utc(2026, 12, 9, 21))
      original.update!(status: "rescheduled")
      moved = book(at: Time.utc(2026, 12, 12, 21), rescheduled_from_id: original.id)

      scan(Time.utc(2026, 12, 10, 19))
      scan(Time.utc(2026, 12, 11, 21))
      scan(Time.utc(2026, 12, 12, 19))

      expect(dispatches).to eq([ [ original.id, "reminder:24h" ], [ moved.id, "reminder:24h" ], [ moved.id, "reminder:2h" ] ])
    end
  end

  it "solo pide recordatorios de citas por venir: ni atendidas, ni canceladas, ni ausencias" do
    grant("whatsapp")
    %w[checked_in cancelled no_show completed].each_with_index do |status, index|
      book(at: starts_at + (index * 30).minutes, who: create(:customer, company:), status:)
    end
    scan(Time.utc(2026, 12, 9, 21))

    expect(dispatches).to be_empty
  end

  it "criterio 6: sin consentimiento de WhatsApp pero con el de correo, el recordatorio sale por correo", :aggregate_failures do
    grant("email")
    book(at: Time.utc(2026, 12, 10, 15))
    scan(Time.utc(2026, 12, 9, 15))
    travel_to(Time.utc(2026, 12, 9, 15, 1)) { drain }

    expect(reminders.order(:channel).pluck(:channel, :status)).to eq([ %w[email sent], %w[whatsapp skipped_no_consent] ])
    expect(ActionMailer::Base.deliveries.sole.subject).to eq("Recordatorio: mañana a las 9:00 a. m. en Estética Rosa")
  end

  it "sin ningún consentimiento no se envía ningún recordatorio" do
    book
    scan(Time.utc(2026, 12, 9, 21))
    travel_to(Time.utc(2026, 12, 9, 21, 1)) { drain }

    expect(reminders.pluck(:status).uniq).to eq([ "skipped_no_consent" ])
  end

  it "una cita cancelada después de pedir el recordatorio y antes de enviarlo no recibe nada", :aggregate_failures do
    grant("whatsapp")
    appointment = book
    scan(Time.utc(2026, 12, 9, 21))
    appointment.update!(status: "cancelled", cancelled_by: "staff", cancellation_reason: "customer_request")

    travel_to(Time.utc(2026, 12, 9, 21, 1)) { drain }

    expect(reminders.sole).to have_attributes(status: "skipped_obsolete", provider_message_id: nil)
  end

  it "una cita que ya empezó cuando el envío por fin corre no recibe el recordatorio" do
    grant("whatsapp")
    book
    scan(Time.utc(2026, 12, 10, 19))

    travel_to(Time.utc(2026, 12, 10, 21, 1)) { drain }

    expect(reminders.sole.status).to eq("skipped_obsolete")
  end

  describe "clientes restaurados del archivo" do
    before { grant("whatsapp") }

    it "no avisa de una cita reservada antes de restaurar al cliente (el número pudo ser de otra persona)" do
      book
      customer.update!(restored_at: Time.utc(2026, 12, 5))
      scan(Time.utc(2026, 12, 9, 21))

      expect(dispatches).to be_empty
    end

    it "tampoco de una cita movida cuyo origen es anterior a la restauración" do
      original = book(at: Time.utc(2026, 12, 8, 21), status: "rescheduled")
      moved = travel_to(Time.utc(2026, 12, 6)) do
        create(:appointment, professional:, branch:, customer:, starts_at:, ends_at: starts_at + 30.minutes, rescheduled_from_id: original.id)
      end
      customer.update!(restored_at: Time.utc(2026, 12, 5))
      scan(Time.utc(2026, 12, 9, 21))

      expect(dispatches).not_to include([ moved.id, "reminder:24h" ])
    end

    it "sí avisa de una cita reservada después de restaurarlo" do
      customer.update!(restored_at: Time.utc(2026, 11, 30))
      appointment = book
      scan(Time.utc(2026, 12, 9, 21))

      expect(dispatches).to eq([ [ appointment.id, "reminder:24h" ] ])
    end

    it "el envío vuelve a mirar: si el cliente se restaura entre pedir y enviar, no sale" do
      book
      scan(Time.utc(2026, 12, 9, 21))
      customer.update!(restored_at: Time.utc(2026, 12, 9, 21, 1))

      travel_to(Time.utc(2026, 12, 9, 21, 2)) { drain }

      expect(reminders.sole.status).to eq("skipped_obsolete")
    end
  end

  it "no pide nada para un cliente archivado ni lo reporta como error", :aggregate_failures do
    book
    customer.update!(archived_at: Time.utc(2026, 12, 2))
    allow(Rails.error).to receive(:report)

    scan(Time.utc(2026, 12, 9, 21))

    expect(dispatches).to be_empty
    expect(Rails.error).not_to have_received(:report)
  end

  it "una cita de otra organización a la misma hora no entra en el escaneo de esta" do
    other = create(:organization)
    with_tenant(other) do
      other_company = create(:company)
      Modules::Enable.call(company: other_company, key: "appointments")
      create(:appointment, professional: create(:professional, company: other_company), starts_at:, ends_at: starts_at + 30.minutes)
    end
    scan(Time.utc(2026, 12, 9, 21))

    expect(with_tenant(other) { Appointments::ReminderDispatch.count }).to eq(0)
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
