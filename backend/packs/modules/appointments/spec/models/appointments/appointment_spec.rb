require "rails_helper"

RSpec.describe Appointments::Appointment do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:) }
  let(:professional) { create_in(organization, :professional, company:) }

  def build_for(**attributes) = build(:appointment, professional:, branch:, **attributes)

  describe "índices" do
    let(:indexed_columns) { ActiveRecord::Base.connection.indexes(:appointments).map(&:columns) }

    it "toda clave foránea tiene un índice que empieza por sus columnas", :aggregate_failures do
      ActiveRecord::Base.connection.foreign_keys(:appointments).each do |foreign_key|
        columns = Array(foreign_key.column)

        expect(indexed_columns).to include(a_collection_starting_with(columns)), "#{foreign_key.name} has no index"
      end
    end

    it "todo índice compuesto empieza por organization_id" do
      column_lists = indexed_columns.select { it.is_a?(Array) && it.size > 1 }

      expect(column_lists.map(&:first).uniq).to eq(%w[organization_id])
    end

    it "las dos exclusiones de agenda existen como índices de expresión", :aggregate_failures do
      expressions = ActiveRecord::Base.connection.indexes(:appointments).select { it.columns.is_a?(String) }.map(&:name)

      expect(expressions).to contain_exactly("no_overlap_professional", "no_overlap_resource")
    end

    it "tiene los índices de agenda", :aggregate_failures do
      expect(indexed_columns).to include(%w[organization_id branch_id starts_at], %w[organization_id professional_id starts_at])
    end

    it "el índice de lectura del motor es parcial, sobre las citas que bloquean y acotado por blocks_to", :aggregate_failures do
      engine_index = ActiveRecord::Base.connection.indexes(:appointments).find { it.name == "idx_appointments_professional_blocks" }

      expect(engine_index.columns).to eq(%w[organization_id professional_id blocks_to])
      expect(engine_index.where).to include("cancelled").and include("rescheduled").and include("status")
      expect(indexed_columns).not_to include(%w[organization_id professional_id blocks_from])
    end

    def a_collection_starting_with(columns) = satisfy { |candidate| candidate.first(columns.size) == columns }
  end

  describe "próximas y pasadas" do
    def now = Time.utc(2026, 11, 20, 12)
    let(:rows) do
      {
        scheduled_future: [ "scheduled", now + 1.day ], confirmed_future: [ "confirmed", now + 2.days ], checked_in_future: [ "checked_in", now + 3.days ],
        confirmed_now: [ "confirmed", now ], completed_past: [ "completed", now - 1.day ], no_show_past: [ "no_show", now - 2.days ],
        cancelled_past: [ "cancelled", now - 3.days ], cancelled_future: [ "cancelled", now + 4.days ], scheduled_past: [ "scheduled", now - 4.days ],
        rescheduled_past: [ "rescheduled", now - 5.days ], rescheduled_future: [ "rescheduled", now + 5.days ]
      }.transform_values { |status, starts_at| create(:appointment, professional:, branch:, status:, starts_at:) }
    end

    it "upcoming_at devuelve solo las programadas o confirmadas posteriores a now" do
      with_tenant(organization) do
        expect(described_class.upcoming_at(now)).to match_array(rows.values_at(:scheduled_future, :confirmed_future))
      end
    end

    it "past_at devuelve todo lo que no es próxima ni reprogramada, incluida la confirmada exactamente en now" do
      with_tenant(organization) do
        expect(described_class.past_at(now)).to match_array(
          rows.values_at(:checked_in_future, :confirmed_now, :completed_past, :no_show_past, :cancelled_past, :cancelled_future, :scheduled_past)
        )
      end
    end

    it "las reprogramadas no están en ninguna de las dos" do
      with_tenant(organization) do
        rescheduled = rows.values_at(:rescheduled_past, :rescheduled_future)

        expect(described_class.upcoming_at(now) + described_class.past_at(now)).not_to include(*rescheduled)
      end
    end

    it "próximas y pasadas son disjuntas y suman todas las no reprogramadas" do
      with_tenant(organization) do
        rows

        expect(described_class.upcoming_at(now).ids + described_class.past_at(now).ids).to match_array(described_class.where.not(status: "rescheduled").ids)
      end
    end
  end

  describe ".blocking" do
    it "excluye las citas canceladas y reprogramadas y conserva el resto", :aggregate_failures do
      with_tenant(organization) do
        statuses = %w[scheduled confirmed completed no_show cancelled rescheduled]
        rows = statuses.each_with_index.to_h do |status, index|
          [ status, create(:appointment, professional:, branch:, status:, starts_at: Time.utc(2026, 11, 16, 8 + index)) ]
        end

        expect(described_class.blocking).to match_array(rows.values_at("scheduled", "confirmed", "completed", "no_show"))
      end
    end
  end

  describe ".overlapping" do
    let(:base) { Time.utc(2026, 11, 16, 10) }

    def booked = create(:appointment, professional:, branch:, starts_at: base, ends_at: base + 30.minutes)

    it "usa el bloqueo (blocks_*) y no el horario de la cita", :aggregate_failures do
      with_tenant(organization) do
        padded = create(:appointment, professional:, branch:, starts_at: base, ends_at: base + 30.minutes,
                                      blocks_from: base - 10.minutes, blocks_to: base + 40.minutes)

        expect(described_class.overlapping(base - 5.minutes, base - 1.minute)).to contain_exactly(padded)
        expect(described_class.overlapping(base + 35.minutes, base + 50.minutes)).to contain_exactly(padded)
      end
    end

    it "es semiabierto: una cita que termina donde empieza el rango, o empieza donde termina, no solapa", :aggregate_failures do
      with_tenant(organization) do
        appointment = booked

        expect(described_class.overlapping(base + 30.minutes, base + 60.minutes)).to be_empty
        expect(described_class.overlapping(base - 30.minutes, base)).to be_empty
        expect(described_class.overlapping(base + 29.minutes, base + 60.minutes)).to contain_exactly(appointment)
        expect(described_class.overlapping(base - 30.minutes, base + 1.minute)).to contain_exactly(appointment)
      end
    end

    it "encuentra la cita que contiene el rango entero y la que lo contiene por dentro", :aggregate_failures do
      with_tenant(organization) do
        appointment = booked

        expect(described_class.overlapping(base + 10.minutes, base + 20.minutes)).to contain_exactly(appointment)
        expect(described_class.overlapping(base - 1.hour, base + 2.hours)).to contain_exactly(appointment)
      end
    end
  end

  describe "claves foráneas compuestas (adversarial, tenancy)" do
    let(:other_company) { create_in(organization, :company) }

    it "persiste una cita de la misma empresa" do
      with_tenant(organization) { expect(build_for.save!).to be(true) }
    end

    it "rechaza una sucursal de OTRA empresa de la misma organización", :aggregate_failures do
      with_tenant(organization) do
        foreign_branch = create(:branch, company: other_company)

        expect { savepoint { build_for(branch: foreign_branch).save!(validate: false) } }
          .to raise_error(ActiveRecord::InvalidForeignKey, /fk_appointments_branch/)
      end
    end

    it "rechaza un profesional de OTRA empresa de la misma organización", :aggregate_failures do
      with_tenant(organization) do
        foreign_professional = create(:professional, company: other_company)

        expect { savepoint { build_for.tap { it.professional_id = foreign_professional.id }.save!(validate: false) } }
          .to raise_error(ActiveRecord::InvalidForeignKey, /fk_appointments_professional/)
      end
    end
  end
end
