require "rails_helper"
require_relative "summary_world"

# Branch hours are 14:00-18:00 local on Monday, in 15 minute steps.
RSpec.describe Appointments::Summary::Today do
  include_context "con un negocio de prueba"

  def monday(*parts) = local(2026, 11, 16, *parts)

  before do
    create(:professional_branch_assignment, professional:, branch:)
    open_from("14:00", "18:00")
  end

  def open_from(starts, ends)
    Appointments::WeeklySchedule.where(branch_id: branch.id).delete_all
    [ nil, professional ].each { create(:weekly_schedule, branch:, professional: it, weekday: 1, starts_at_local: starts, ends_at_local: ends) }
  end

  def today(now: monday(8)) = described_class.call(company:, branch: Tenancy::Directory.branches.find(branch.id), now:)

  def busy(from, to, **attributes)
    book(at: from, status: "scheduled", ends_at: to, blocks_to: to, **attributes)
  end

  it "con una cita a media tarde quedan dos huecos" do
    busy(monday(15), monday(16))

    expect(today.free_gaps).to eq(2)
  end

  it "cuenta los márgenes del servicio como ocupado" do
    busy(monday(14, 20), monday(17, 50), blocks_from: monday(14, 10), blocks_to: monday(17, 55))

    expect(today.free_gaps).to eq(0)
  end

  it "cuenta desde el paso siguiente a la hora actual y nada tras el cierre", :aggregate_failures do
    busy(monday(16, 15), monday(17))

    expect(today(now: monday(16, 10)).free_gaps).to eq(1)
    expect(today(now: monday(18, 30)).free_gaps).to eq(0)
  end

  it "no cuenta un intervalo menor que el paso" do
    busy(monday(14, 10), monday(18))

    expect(today.free_gaps).to eq(0)
  end

  it "solo cuenta desde las 12:00 aunque se abra antes" do
    open_from("08:00", "12:00")

    expect(today.free_gaps).to eq(0)
  end

  it "una ausencia y una cita en otra sucursal también ocupan al profesional" do
    other = create(:branch, company:)
    create(:professional_branch_assignment, professional:, branch: other)
    busy(monday(14), monday(16), where: other)
    create(:time_off, professional:, starts_at: monday(16), ends_at: monday(18))

    expect(today.free_gaps).to eq(0)
  end

  it "no cuenta a un profesional en pausa ni a uno de otra sucursal" do
    professional.update!(active: false)
    create(:professional, company:)

    expect(today.free_gaps).to eq(0)
  end

  it "una sucursal inactiva no tiene huecos" do
    branch.update!(status: "inactive")

    expect(today.free_gaps).to eq(0)
  end

  it "cuenta las citas del día sin canceladas ni reprogramadas, y por confirmar solo las agendadas" do
    busy(monday(14), monday(14, 30))
    book(at: monday(15), status: "confirmed")
    book(at: monday(16), status: "cancelled")
    book(at: monday(17), status: "rescheduled")
    book(at: local(2026, 11, 17, 9), status: "scheduled")

    result = today

    expect([ result.appointments, result.to_confirm ]).to eq([ 2, 1 ])
  end

  it "lanza las mismas consultas con 1 o con 5 profesionales" do
    count = lambda do
      seen = 0
      callback = ->(*, payload) { seen += 1 unless %w[SCHEMA TRANSACTION CACHE].include?(payload[:name]) || payload[:cached] }
      ActiveSupport::Notifications.subscribed(callback, "sql.active_record") { today }
      seen
    end
    today
    one = count.call
    4.times do
      person = create(:professional, company:)
      create(:professional_branch_assignment, professional: person, branch:)
      create(:weekly_schedule, branch:, professional: person, weekday: 1, starts_at_local: "14:00", ends_at_local: "18:00")
    end

    expect(count.call).to eq(one)
  end
end
