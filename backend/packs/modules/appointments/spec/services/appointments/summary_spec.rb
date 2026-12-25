require "rails_helper"
require_relative "summary/summary_world"

RSpec.describe Appointments::Summary do
  include_context "con un negocio de prueba"

  def summary(unit: "month", date: Date.new(2026, 11, 10), now: local(2026, 12, 20, 10), branches: [ branch ])
    described_class.call(company:, branches:, unit:, date:, now:)
  end

  def buckets(result) = result.series.buckets.reject { it.attended.zero? }.to_h { [ it.from, it.attended ] }

  def names(rows) = rows.map { [ it.name, it.attended ] }

  def second_branch(name: "Norte", **attributes)
    create(:branch, company:, name:, **attributes).tap { create(:professional_branch_assignment, professional:, branch: it) }
  end

  it "un trimestre se agrupa por semana en la hora de la empresa y una cancelada no cuenta" do
    book(at: local(2026, 10, 6, 9))
    book(at: local(2026, 10, 13, 9))
    book(at: local(2026, 10, 13, 10), status: "cancelled")

    result = summary(unit: "quarter")

    expect(result.series.unit).to eq("week")
    expect(buckets(result)).to eq(Date.new(2026, 10, 5) => 1, Date.new(2026, 10, 12) => 1)
    expect(result.figures.attended).to eq(2)
  end

  it "un domingo a las 23:30 cae en su semana local aunque en UTC ya sea lunes" do
    book(at: local(2026, 10, 11, 23, 30))

    expect(buckets(summary(unit: "quarter"))).to eq(Date.new(2026, 10, 5) => 1)
  end

  it "rellena con ceros, no pasa de hoy y la serie y las sucursales suman las atendidas" do
    north = second_branch
    book(at: local(2026, 11, 3, 9))
    book(at: local(2026, 11, 3, 10), where: north)
    book(at: local(2026, 11, 5, 9), where: north)

    result = summary(now: local(2026, 11, 7, 12), branches: [ branch, north ])

    expect(result.series.buckets.map(&:from)).to eq((Date.new(2026, 11, 1)..Date.new(2026, 11, 7)).to_a)
    expect(result.series.buckets.sum(&:attended)).to eq(3)
    expect(names(result.branch_ranking)).to eq([ [ "Norte", 2 ], [ "Centro", 1 ] ])
  end

  it "con una sola sucursal no trae el reparto por sucursal" do
    expect(summary.branch_ranking).to be_nil
  end

  it "lista como máximo 5 servicios y 4 profesionales, con empate por nombre y servicios archivados incluidos" do
    services = %w[Fade Barba Corte Tinte Cejas Masaje].map { service(it) }
    services.each { book(services: [ it ]) }
    book(services: [ services.last ])
    services[1].update!(archived_at: Time.current)
    others = %w[Zoe Beto Carla Dani].map do |name|
      create(:professional, company:, display_name: name).tap { create(:professional_branch_assignment, professional: it, branch:) }
    end
    others.each { book(who: it) }

    result = summary

    expect(names(result.top_services)).to eq([ [ "Masaje", 2 ], [ "Barba", 1 ], [ "Cejas", 1 ], [ "Corte", 1 ], [ "Fade", 1 ] ])
    expect(names(result.top_professionals)).to eq([ [ "Ana", 7 ], [ "Beto", 1 ], [ "Carla", 1 ], [ "Dani", 1 ] ])
  end

  it "usa en todas las sucursales la zona de la sucursal más antigua, y suman el total" do
    branch.id
    tokyo = second_branch(name: "Este", time_zone: "Asia/Tokyo")
    book(at: local(2026, 11, 30, 22, 0), where: tokyo)
    book(at: local(2026, 11, 30, 23, 0))

    result = summary(branches: [ branch, tokyo ])

    expect(result.period.time_zone).to eq("America/Managua")
    expect(result.figures.attended).to eq(2)
    expect(summary(branches: [ tokyo ]).figures.attended).to eq(1)
  end

  describe "comparación" do
    it "compara con el mismo tramo del periodo anterior" do
      book(at: local(2026, 10, 5, 9))
      book(at: local(2026, 10, 25, 9))

      result = summary(now: local(2026, 11, 10, 12))

      expect([ result.comparison.from, result.comparison.through ]).to eq([ Date.new(2026, 10, 1), Date.new(2026, 10, 10) ])
      expect(result.comparison.figures.attended).to eq(1)
    end

    it "sin citas anteriores es el primer periodo, aunque haya una cancelada antes" do
      book(at: local(2026, 10, 5, 9), status: "cancelled")
      book(at: local(2026, 11, 5, 9))

      comparison = summary.comparison

      expect([ comparison.first_period, comparison.figures ]).to eq([ true, nil ])
    end

    it "con historia pero sin citas en el tramo comparado no hay cifras anteriores ni es el primer periodo" do
      book(at: local(2026, 11, 20, 9))

      comparison = summary(date: Date.new(2026, 12, 1), now: local(2026, 12, 10, 12)).comparison

      expect([ comparison.first_period, comparison.figures ]).to eq([ false, nil ])
    end
  end

  it "sin sucursales responde ceros en UTC" do
    result = summary(branches: [])

    expect([ result.figures.attended, result.top_services, result.branch_ranking, result.today ]).to eq([ 0, [], nil, nil ])
  end

  describe "rendimiento" do
    def statements
      seen = []
      callback = lambda do |*, payload|
        seen << payload[:sql] unless %w[SCHEMA TRANSACTION CACHE].include?(payload[:name]) || payload[:cached]
      end
      ActiveSupport::Notifications.subscribed(callback, "sql.active_record") { yield }
      seen
    end

    it "lanza el mismo número de consultas con 1 cita y 1 sucursal que con 60 citas y 3 sucursales" do
      north = second_branch
      south = second_branch(name: "Sur")
      haircut = service("Corte")
      book(services: [ haircut ])
      book(where: north, services: [ haircut ])
      few = statements { summary(branches: [ branch, north ]) }.size
      60.times { |index| book(where: [ branch, north, south ][index % 3], services: [ haircut ]) }

      expect(statements { summary(branches: [ branch, north, south ]) }.size).to eq(few)
    end

    it "la serie de un año lee las citas por el índice de sucursal e inicio" do
      statement = ActiveRecord::Base.connection.unprepared_statement do
        statements { summary(unit: "year") }.find { it.include?("date_trunc") }
      end
      seed = <<~SQL
        INSERT INTO {{clone}} (id, organization_id, company_id, branch_id, professional_id, customer_id, status, source, starts_at, ends_at,
          blocks_from, blocks_to, created_by_type, lock_version, created_at, updated_at)
        SELECT uuidv7(), '#{organization.id}', '#{company.id}', CASE WHEN n % 50 = 0 THEN '#{branch.id}'::uuid ELSE uuidv7() END,
          uuidv7(), uuidv7(), 'completed', 'panel', moment, moment + interval '30 minutes', moment, moment + interval '30 minutes', 'system', 0, moment, moment
        FROM generate_series(1, 20000) n, LATERAL (SELECT timestamp '2020-01-01' + n * interval '3 hours' AS moment) times
      SQL

      plan, index = IndexPlanProbe.explain_on_clone(table: "appointments", statement:, index_name: "idx_appointments_branch_starts", seed_sql: seed)

      expect(plan).to include(index)
    end
  end
end
