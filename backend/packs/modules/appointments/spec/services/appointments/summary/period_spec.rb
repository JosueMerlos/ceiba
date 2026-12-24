require "rails_helper"

RSpec.describe Appointments::Summary::Period do
  def managua = "America/Managua"

  def period(unit:, date:, now:, zone: managua) = described_class.new(unit:, date:, zone:, now:)

  # Wall clock in Managua (UTC-6, no DST).
  def local(*parts, zone: managua) = ActiveSupport::TimeZone[zone].local(*parts)

  describe "límites locales" do
    it "a las 23:30 del último día en la zona, el instante sigue en ese mes aunque en UTC ya sea otro" do
      now = local(2026, 11, 30, 23, 30)

      result = period(unit: "month", date: now.to_date, now:)

      expect(result.from).to eq(Date.new(2026, 11, 1))
      expect(result.range).to eq(local(2026, 11, 1).utc...now.utc)
    end

    it "con horario de verano los límites siguen siendo medianoche local" do
      zone = "America/New_York"
      now = local(2026, 12, 20, 12, zone:)

      result = period(unit: "month", date: Date.new(2026, 11, 5), now:, zone:)

      expect(result.range).to eq(local(2026, 11, 1, zone:).utc...local(2026, 12, 1, zone:).utc)
    end
  end

  describe "trimestre agrupado por semana" do
    subject(:result) { period(unit: "quarter", date: Date.new(2026, 11, 3), now: local(2026, 12, 15, 10)) }

    it "trae 12 semanas y la primera empieza el 1 de octubre", :aggregate_failures do
      expect(result.bucket_unit).to eq("week")
      expect(result.buckets.size).to eq(12)
      expect(result.buckets.first(2)).to eq([ Date.new(2026, 10, 1), Date.new(2026, 10, 5) ])
      expect(result.buckets.last).to eq(Date.new(2026, 12, 14))
    end

    it "asigna un lunes al cubo de su semana y los primeros días al recortado", :aggregate_failures do
      expect(result.bucket_for(Date.new(2026, 9, 28))).to eq(Date.new(2026, 10, 1))
      expect(result.bucket_for(Date.new(2026, 10, 5))).to eq(Date.new(2026, 10, 5))
    end

    it "una semana que cruza el año no pierde ni duplica días" do
      crossing = period(unit: "quarter", date: Date.new(2027, 1, 10), now: local(2027, 1, 20, 10))

      expect(crossing.buckets).to eq([ Date.new(2027, 1, 1), Date.new(2027, 1, 4), Date.new(2027, 1, 11), Date.new(2027, 1, 18) ])
    end
  end

  describe "cubos por día y por mes" do
    it "el mes en curso llega solo hasta hoy" do
      result = period(unit: "month", date: Date.new(2026, 12, 1), now: local(2026, 12, 15, 10))

      expect(result.bucket_unit).to eq("day")
      expect(result.buckets).to eq((Date.new(2026, 12, 1)..Date.new(2026, 12, 15)).to_a)
    end

    it "un año cerrado trae los doce meses", :aggregate_failures do
      result = period(unit: "year", date: Date.new(2025, 6, 1), now: local(2026, 12, 15, 10))

      expect(result.bucket_unit).to eq("month")
      expect(result.buckets.size).to eq(12)
      expect([ result.from, result.to, result.through ]).to eq([ Date.new(2025, 1, 1), Date.new(2025, 12, 31), Date.new(2025, 12, 31) ])
    end
  end

  describe "comparación a la fecha" do
    def cut(unit, *now_parts)
      now = local(*now_parts)
      period(unit:, date: now.to_date, now:).previous_range.end
    end

    it "en curso el corte anterior es el mismo día y hora un periodo atrás", :aggregate_failures do
      result = period(unit: "month", date: Date.new(2026, 12, 1), now: local(2026, 12, 15, 10, 30))

      expect(result.in_progress?).to be(true)
      expect(result.through).to eq(Date.new(2026, 12, 15))
      expect(result.previous_range).to eq(local(2026, 11, 1).utc...local(2026, 11, 15, 10, 30).utc)
      expect([ result.previous_from, result.previous_through ]).to eq([ Date.new(2026, 11, 1), Date.new(2026, 11, 15) ])
    end

    it "si el día no existe, el corte es el inicio del mes siguiente al destino", :aggregate_failures do
      expect(cut("month", 2027, 3, 31, 10)).to eq(local(2027, 3, 1).utc)
      expect(cut("month", 2028, 3, 30, 10)).to eq(local(2028, 3, 1).utc)
      expect(cut("quarter", 2027, 5, 31, 10)).to eq(local(2027, 3, 1).utc)
      expect(cut("quarter", 2026, 12, 31, 10)).to eq(local(2026, 10, 1).utc)
      expect(cut("year", 2028, 2, 29, 10)).to eq(local(2027, 3, 1).utc)
    end

    it "el día recortado cuenta entero en la fecha del tramo anterior" do
      now = local(2027, 3, 31, 10)

      expect(period(unit: "month", date: now.to_date, now:).previous_through).to eq(Date.new(2027, 2, 28))
    end

    it "un periodo cerrado se compara completo contra completo", :aggregate_failures do
      result = period(unit: "month", date: Date.new(2026, 10, 9), now: local(2026, 12, 15, 10))

      expect(result.in_progress?).to be(false)
      expect(result.previous_range).to eq(local(2026, 9, 1).utc...local(2026, 10, 1).utc)
      expect(result.previous_through).to eq(Date.new(2026, 9, 30))
    end
  end
end
