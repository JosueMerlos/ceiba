require "rails_helper"

# Weekly counts of one company. Every example that expects data seeds TWO organizations, so reading without context (zero
# rows under row level security) or mixing them both fail.
RSpec.describe Appointments::WeeklyMetrics do
  let(:zone) { "America/Managua" }
  # Two complete weeks: Monday 2 to Sunday 15 November 2026.
  let(:from) { Date.new(2026, 11, 2) }
  let(:to) { Date.new(2026, 11, 15) }

  def local(day, hour = 10, minute = 0, time_zone: zone) = ActiveSupport::TimeZone[time_zone].local(2026, 11, day, hour, minute)

  def business
    organization = create(:organization)
    company = create_in(organization, :company)
    branch = create_in(organization, :branch, company:, time_zone: zone)
    professional = create_in(organization, :professional, company:)
    customer = create_in(organization, :customer, company:)
    { organization:, company:, branch:, professional:, customer: }
  end

  def book(world, at:, status: "completed", created_at: at - 1.day, **attributes)
    create_in(world[:organization], :appointment, professional: world[:professional], customer: world[:customer], branch: world[:branch],
                                                  starts_at: at, ends_at: at + 5.minutes, status:, created_at:, **attributes)
  end

  def remind(world, appointment, at:, kind: "h24", status: "sent", channel: "whatsapp")
    dispatch = create_in(world[:organization], :reminder_dispatch, appointment:, kind:)
    create_in(world[:organization], :delivery, customer: world[:customer], template_key: "appointment_reminder", purpose: "appointment_reminders",
                                               channel:, status:, sent_at: (at if status == "sent"), idempotency_key: dispatch.idempotency_key)
  end

  def thank(world, appointment, status: "sent")
    create_in(world[:organization], :delivery, customer: world[:customer], template_key: "appointment_attendance_confirmed", purpose: "appointment_reminders",
                                               channel: "whatsapp", status:, sent_at: (Time.current if status == "sent"),
                                               idempotency_key: "appointment:#{appointment.id}:attendance_thanks")
  end

  def weeks(world, first: from, last: to)
    with_tenant(world[:organization]) { described_class.call(company: world[:company], from: first, to: last, time_zone: zone) }
  end

  def total(world, field) = weeks(world).sum(&field)

  it "cuenta cada métrica por separado en cada organización", :aggregate_failures do
    one = business
    two = business
    { one => 1, two => 2 }.each do |world, factor|
      factor.times do |index|
        attended = book(world, at: local(3, 9 + index), source: "public_booking")
        remind(world, attended, at: local(2, 9))
        thank(world, attended)
        book(world, at: local(4, 9 + index), status: "no_show")
      end
    end

    { one => 1, two => 2 }.each do |world, factor|
      expect(weeks(world).map(&:from)).to eq([ from, from + 7 ])
      expect(weeks(world).first.to_h).to eq(from:, finished: factor * 2, no_shows: factor, created: factor * 2, online: factor, reminded: factor, confirmed: factor)
      expect(weeks(world).last.to_h).to eq(from: from + 7, finished: 0, no_shows: 0, created: 0, online: 0, reminded: 0, confirmed: 0)
    end
  end

  it "separa el domingo a las 23:59 del lunes a las 00:00 en la hora del negocio" do
    world = business
    book(world, at: local(8, 23, 50))
    book(world, at: local(9, 0, 0))

    expect(weeks(world).map(&:finished)).to eq([ 1, 1 ])
  end

  it "usa la zona pedida para fijar la semana" do
    world = business
    book(world, at: Time.utc(2026, 11, 9, 3))

    tokyo = with_tenant(world[:organization]) { described_class.call(company: world[:company], from:, to:, time_zone: "Asia/Tokyo") }

    expect([ weeks(world).map(&:finished), tokyo.map(&:finished) ]).to eq([ [ 1, 0 ], [ 0, 1 ] ])
  end

  it "solo cuenta como terminadas las atendidas y las ausencias" do
    world = business
    %w[cancelled scheduled confirmed checked_in completed].each_with_index { |status, index| book(world, at: local(3, 9 + index), status:) }

    expect([ total(world, :finished), total(world, :no_shows) ]).to eq([ 1, 0 ])
  end

  it "cuenta una sola vez, en línea y en su semana de creación, una reserva pública movida desde el panel" do
    world = business
    original = book(world, at: local(3), status: "rescheduled", source: "public_booking", created_at: local(2))
    book(world, at: local(10), status: "scheduled", source: "panel", created_at: local(9), rescheduled_from_id: original.id)

    expect(weeks(world).map { [ it.created, it.online ] }).to eq([ [ 1, 1 ], [ 0, 0 ] ])
  end

  it "cuenta como creada una cita que luego se canceló" do
    world = business
    book(world, at: local(3), status: "cancelled")

    expect(total(world, :created)).to eq(1)
  end

  describe "recordatorios" do
    it "cuenta citas recordadas y confirmadas: 40 y 30", :aggregate_failures do
      world = business
      other = business
      remind(other, book(other, at: local(3)), at: local(2))
      40.times do |index|
        appointment = book(world, at: local(3 + (index / 20), 8 + (index % 20 / 2), index % 2 * 30))
        remind(world, appointment, at: local(2))
        thank(world, appointment) if index < 30
      end

      expect([ total(world, :reminded), total(world, :confirmed) ]).to eq([ 40, 30 ])
    end

    it "dos recordatorios de una cita cuentan 1, aunque salgan por canales distintos" do
      world = business
      appointment = book(world, at: local(4))
      remind(world, appointment, at: local(3), kind: "h24")
      remind(world, appointment, at: local(4, 7), kind: "h2", channel: "email")

      expect(total(world, :reminded)).to eq(1)
    end

    it "pone el recordatorio y su confirmación en la semana del recordatorio" do
      world = business
      appointment = book(world, at: local(10))
      remind(world, appointment, at: local(8, 18))
      thank(world, appointment, status: "failed")

      expect(weeks(world).map { [ it.reminded, it.confirmed ] }).to eq([ [ 1, 1 ], [ 0, 0 ] ])
    end

    it "no cuenta en el tramo una cita recordada por primera vez antes de él" do
      world = business
      appointment = book(world, at: local(9))
      remind(world, appointment, at: local(8), kind: "h24")
      remind(world, appointment, at: local(9, 7), kind: "h2")

      expect(weeks(world, first: from + 7).sum(&:reminded)).to eq(0)
      expect(weeks(world).map(&:reminded)).to eq([ 1, 0 ])
    end

    describe "de una cita movida" do
      # The appointment the business moved: the old row stays as `rescheduled` and the new one points to it.
      def move(world, appointment, to:)
        appointment.update_columns(status: "rescheduled")
        book(world, at: to, status: "completed", rescheduled_from_id: appointment.id)
      end

      it "recordada, movida, recordada otra vez y confirmada cuenta 1 enviado y 1 confirmado" do
        world = business
        original = book(world, at: local(4))
        remind(world, original, at: local(3))
        moved = with_tenant(world[:organization]) { move(world, original, to: local(6)) }
        remind(world, moved, at: local(5))
        thank(world, moved)

        expect([ total(world, :reminded), total(world, :confirmed) ]).to eq([ 1, 1 ])
      end

      it "con el cambio en otra semana cuenta en la del primer recordatorio, confirmada en cualquier eslabón", :aggregate_failures do
        world = business
        other = business
        remind(other, book(other, at: local(3)), at: local(2))
        original = book(world, at: local(5))
        remind(world, original, at: local(4))
        first_move = with_tenant(world[:organization]) { move(world, original, to: local(11)) }
        remind(world, first_move, at: local(10))
        thank(world, first_move)
        second_move = with_tenant(world[:organization]) { move(world, first_move, to: local(13)) }
        remind(world, second_move, at: local(12))

        expect(weeks(world).map { [ it.reminded, it.confirmed ] }).to eq([ [ 1, 1 ], [ 0, 0 ] ])
        # The confirmation counts even when it came after the stretch asked.
        expect(weeks(world, last: from + 6).map { [ it.reminded, it.confirmed ] }).to eq([ [ 1, 1 ] ])
      end

      it "no cuenta en el tramo una cadena recordada por primera vez antes de él" do
        world = business
        original = book(world, at: local(6))
        remind(world, original, at: local(5))
        moved = with_tenant(world[:organization]) { move(world, original, to: local(11)) }
        remind(world, moved, at: local(10))
        thank(world, moved)

        expect(weeks(world, first: from + 7).sum(&:reminded)).to eq(0)
        expect(weeks(world).map { [ it.reminded, it.confirmed ] }).to eq([ [ 1, 1 ], [ 0, 0 ] ])
      end
    end

    %w[failed skipped_no_consent skipped_no_address skipped_obsolete pending].each do |status|
      it "no cuenta un recordatorio #{status}" do
        world = business
        remind(world, book(world, at: local(3)), at: local(2), status:)

        expect(total(world, :reminded)).to eq(0)
      end
    end

    it "no cuenta como confirmada una cita que confirmó el personal desde el panel" do
      world = business
      remind(world, book(world, at: local(3), status: "confirmed"), at: local(2))

      expect([ total(world, :reminded), total(world, :confirmed) ]).to eq([ 1, 0 ])
    end
  end

  it "hace las mismas consultas para 1 semana que para 30, sin tocar los precios", :aggregate_failures do
    world = business
    appointment = book(world, at: local(3))
    remind(world, appointment, at: local(2))

    queries = [ from + 6, from + (7 * 30) - 1 ].map do |last|
      statements = []
      subscriber = ->(*, payload) { statements << payload[:sql] unless payload[:name] == "SCHEMA" }
      ActiveSupport::Notifications.subscribed(subscriber, "sql.active_record") { weeks(world, last:) }
      statements
    end

    expect(queries.first.size).to eq(queries.last.size)
    expect(queries.last.join).not_to include("appointment_services")
  end
end
