require "rails_helper"

RSpec.describe "Reglas de las métricas de los pilotos" do
  describe Backoffice::BusinessMetrics::Comparison do
    def compare(finished:, no_shows:, baseline:) = described_class.call(finished:, no_shows:, baseline:).to_h

    it "compara puntos enteros con el dato inicial", :aggregate_failures do
      expect(compare(finished: 100, no_shows: 9, baseline: 18)).to eq(result: "lower", points: 9)
      expect(compare(finished: 100, no_shows: 18, baseline: 9)).to eq(result: "higher", points: 9)
      expect(compare(finished: 1000, no_shows: 86, baseline: 9)).to eq(result: "same", points: 0)
    end

    it "con menos de 20 terminadas no compara, haya dato o no", :aggregate_failures do
      expect(compare(finished: 19, no_shows: 2, baseline: 18)).to eq(result: "few", points: nil)
      expect(compare(finished: 19, no_shows: 2, baseline: nil)).to eq(result: "few", points: nil)
      expect(compare(finished: 20, no_shows: 2, baseline: 18)).to eq(result: "lower", points: 8)
      expect(compare(finished: 20, no_shows: 2, baseline: nil)).to eq(result: "no_baseline", points: nil)
    end
  end

  describe Backoffice::BusinessMetrics::CompleteWeeks do
    let(:zone) { "America/Managua" }
    # Wednesday 18 November 2026 at noon there.
    let(:now) { ActiveSupport::TimeZone[zone].local(2026, 11, 18, 12) }

    def weeks(created_at) = described_class.call(created_at:, time_zone: zone, now:)

    def local(day, hour = 0, minute = 0) = ActiveSupport::TimeZone[zone].local(2026, 11, day, hour, minute)

    it "empieza el lunes siguiente a un alta hecha un lunes a mediodía y acaba el último domingo" do
      expect(weeks(local(2, 12))).to eq([ Date.new(2026, 11, 9) ])
    end

    it "incluye el lunes de un alta a las 00:00 en punto" do
      expect(weeks(local(2))).to eq([ Date.new(2026, 11, 2), Date.new(2026, 11, 9) ])
    end

    it "no tiene ninguna sin una semana entera desde el alta" do
      expect(weeks(local(10))).to eq([])
    end
  end
end
