require "rails_helper"

RSpec.describe Appointments::Staff::BranchFit do
  def slot(weekday, starts, ends) = Appointments::Availability::WeeklySlot.new(weekday:, starts_minute: minutes(starts), ends_minute: minutes(ends))
  def minutes(clock) = clock.split(":").then { |hours, mins| hours.to_i * 60 + mins.to_i }

  let(:weekdays_eight_to_six) { (1..5).map { slot(it, "08:00", "18:00") } }

  describe ".outside" do
    it "no culpa a una franja que cabe en la sucursal" do
      expect(described_class.outside([ slot(1, "09:00", "17:00") ], weekdays_eight_to_six)).to eq([])
    end

    it "culpa a una franja que empieza antes de que abra la sucursal" do
      expect(described_class.outside([ slot(1, "09:00", "12:00"), slot(2, "07:00", "17:00") ], weekdays_eight_to_six)).to eq([ 1 ])
    end

    it "culpa a una franja en un día en que la sucursal cierra" do
      expect(described_class.outside([ slot(6, "08:00", "12:00") ], weekdays_eight_to_six)).to eq([ 0 ])
    end

    it "acepta una franja idéntica a la de la sucursal" do
      expect(described_class.outside([ slot(3, "08:00", "18:00") ], weekdays_eight_to_six)).to eq([])
    end

    it "une las franjas contiguas de la sucursal" do
      branch = [ slot(1, "08:00", "12:00"), slot(1, "12:00", "18:00") ]

      expect(described_class.outside([ slot(1, "09:00", "15:00") ], branch)).to eq([])
    end

    it "culpa a una franja que cruza el almuerzo de la sucursal" do
      branch = [ slot(1, "08:00", "12:00"), slot(1, "14:00", "18:00") ]

      expect(described_class.outside([ slot(1, "11:00", "15:00") ], branch)).to eq([ 0 ])
    end

    it "culpa a todo cuando la sucursal no tiene horario" do
      expect(described_class.outside([ slot(1, "09:00", "10:00"), slot(2, "09:00", "10:00") ], [])).to eq([ 0, 1 ])
    end
  end

  describe ".split" do
    it "separa lo que la sucursal cubre de lo que cierra", :aggregate_failures do
      result = described_class.split([ slot(1, "07:00", "17:00"), slot(6, "08:00", "12:00") ], weekdays_eight_to_six)

      expect(result.effective).to eq([ slot(1, "08:00", "17:00") ])
      expect(result.branch_closed).to eq([ slot(1, "07:00", "08:00"), slot(6, "08:00", "12:00") ])
    end

    it "parte en dos lo que cruza el almuerzo de la sucursal", :aggregate_failures do
      branch = [ slot(1, "08:00", "12:00"), slot(1, "14:00", "18:00") ]
      result = described_class.split([ slot(1, "11:00", "15:00") ], branch)

      expect(result.effective).to eq([ slot(1, "11:00", "12:00"), slot(1, "14:00", "15:00") ])
      expect(result.branch_closed).to eq([ slot(1, "12:00", "14:00") ])
    end

    it "no inventa horas cuando no hay horario propio" do
      result = described_class.split([], weekdays_eight_to_six)

      expect([ result.effective, result.branch_closed ]).to eq([ [], [] ])
    end
  end

  describe ".clocks" do
    it "escribe una franja como la API: día y horas HH:MM" do
      expect(described_class.clocks(slot(2, "08:05", "13:00"))).to eq(weekday: 2, starts_at_local: "08:05", ends_at_local: "13:00")
    end
  end
end
