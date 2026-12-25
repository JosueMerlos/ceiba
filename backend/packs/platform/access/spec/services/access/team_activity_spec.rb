require "rails_helper"

# How many people of each business used the panel each day: who is kept only until the day is closed.
RSpec.describe Access::TeamActivity do
  let(:organization) { create(:organization) }
  let(:zone) { "America/Managua" }
  # 10:00 on Wednesday 18 November 2026 in Managua.
  let(:now) { local(18, 10) }
  let(:users) { create_list(:user, 3) }

  before do
    company = create_in(organization, :company)
    create_in(organization, :branch, company:, time_zone: zone)
  end

  def local(day, hour = 0, minute = 0) = ActiveSupport::TimeZone[zone].local(2026, 11, day, hour, minute)

  def record(user, at: now, organization: self.organization)
    described_class.record(organization_id: organization.id, user_id: user.id, now: at)
  end

  def inside(organization = self.organization, &) = Tenancy.with_context(organization:, &)

  def marks(organization = self.organization) = inside(organization) { Access::TeamActivityMark.order(:day).pluck(:day, :user_id) }

  def closed(organization = self.organization) = inside(organization) { Access::TeamActivityDay.order(:day).pluck(:day, :people_count) }

  def close(at:) = described_class.close_days(now: at)

  def day(number) = Date.new(2026, 11, number)

  describe ".record" do
    it "guarda una marca por persona y día, y solo organización, persona y día", :aggregate_failures do
      3.times { record(users[0]) }
      record(users[1])

      expect(marks).to contain_exactly([ day(18), users[0].id ], [ day(18), users[1].id ])
      expect(Access::TeamActivityMark.column_names).to contain_exactly("id", "organization_id", "user_id", "day")
    end

    it "separa las 23:59 de las 00:00 en la hora del negocio" do
      record(users[0], at: local(17, 23, 59))
      record(users[0], at: local(18, 0, 0))

      expect(marks.map(&:first)).to eq([ day(17), day(18) ])
    end

    it "el id de una marca no codifica la hora" do
      column = Access::TeamActivityMark.columns_hash.fetch("id")

      expect(column.default_function).to eq("gen_random_uuid()")
    end

    it "la segunda vez del día no consulta nada" do
      allow(Rails).to receive(:cache).and_return(ActiveSupport::Cache::MemoryStore.new)
      record(users[0])
      statements = []
      callback = ->(*, payload) { statements << payload[:sql] }

      ActiveSupport::Notifications.subscribed(callback, "sql.active_record") { record(users[0]) }

      expect(statements).to eq([])
    end

    it "la marca de otro proceso no rompe nada" do
      record(users[0])
      allow(Access::TeamActivityMark).to receive(:exists?).and_return(false)
      allow(Rails.error).to receive(:report)

      record(users[0])

      expect(marks.size).to eq(1)
      expect(Rails.error).not_to have_received(:report)
    end

    it "un fallo se reporta y no se propaga", :aggregate_failures do
      allow(Access::TeamActivityMark).to receive(:create!).and_raise(ActiveRecord::StatementInvalid, "sin base")
      allow(Rails.error).to receive(:report)

      expect { record(users[0]) }.not_to raise_error
      expect(Rails.error).to have_received(:report)
    end
  end

  describe ".close_days" do
    # The first run only knows that recording started partway through the 16th.
    before do
      record(users[0], at: local(16, 10))
      record(users[0], at: local(17, 10))
      users.each { |user| record(user, at: local(18, 10)) }
    end

    it "el primer cierre deja sin dato el día en que empezó y cuenta los siguientes", :aggregate_failures do
      close(at: local(19, 1, 20))

      expect(closed).to eq([ [ day(16), nil ], [ day(17), 1 ], [ day(18), 3 ] ])
      expect(marks).to eq([])
    end

    it "retrasado varios días no pierde ningún conteo y un día sin nadie es cero" do
      close(at: local(21, 1, 20))

      expect(closed).to eq([ [ day(16), nil ], [ day(17), 1 ], [ day(18), 3 ], [ day(19), 0 ], [ day(20), 0 ] ])
    end

    it "tras tres días sin ejecutarse cierra los tres" do
      close(at: local(17, 1, 20))
      close(at: local(20, 1, 20))

      expect(closed).to eq([ [ day(16), nil ], [ day(17), 1 ], [ day(18), 3 ], [ day(19), 0 ] ])
    end

    it "no toca el día en curso" do
      close(at: local(18, 23, 59))

      expect(closed).to eq([ [ day(16), nil ], [ day(17), 1 ] ])
      expect(marks.map(&:first).uniq).to eq([ day(18) ])
    end

    it "repetirlo no cambia nada" do
      close(at: local(19, 1, 20))

      expect { close(at: local(19, 1, 20)) }.not_to(change { closed })
    end

    it "borra una marca tardía de un día cerrado sin cambiar su conteo", :aggregate_failures do
      close(at: local(19, 1, 20))
      record(users[1], at: local(17, 23, 59))

      close(at: local(20, 1, 20))

      expect(closed.to_h.fetch(day(17))).to eq(1)
      expect(marks).to eq([])
    end

    it "cierra también una organización suspendida" do
      Tenancy::ChangeOrganizationStatus.suspend(organization_id: organization.id, reason: "Impago")

      close(at: local(19, 1, 20))

      expect(marks).to eq([])
    end

    it "cada negocio cuenta solo lo suyo", :aggregate_failures do
      other = create(:organization)
      create_in(other, :branch, company: create_in(other, :company), time_zone: zone)
      record(users[0], at: local(17, 10), organization: other)
      record(users[0], at: local(18, 10), organization: other)

      close(at: local(19, 1, 20))

      expect(closed(other)).to eq([ [ day(17), nil ], [ day(18), 1 ] ])
      expect(closed.to_h.fetch(day(18))).to eq(3)
    end

    it "un negocio que nadie ha usado cuenta cero desde su primer cierre, no sin dato", :aggregate_failures do
      unused = create(:organization)
      create_in(unused, :branch, company: create_in(unused, :company), time_zone: zone)

      close(at: local(19, 1, 20))
      close(at: local(22, 1, 20))

      expect(closed(unused)).to eq([ [ day(18), nil ], [ day(19), 0 ], [ day(20), 0 ], [ day(21), 0 ] ])
    end

    it "con solo marcas de hoy, el primer cierre empieza en ayer y no pierde lo de hoy", :aggregate_failures do
      late = create(:organization)
      create_in(late, :branch, company: create_in(late, :company), time_zone: zone)
      record(users[0], at: local(19, 10), organization: late)

      close(at: local(19, 23))
      close(at: local(20, 1, 20))

      expect(closed(late)).to eq([ [ day(18), nil ], [ day(19), 1 ] ])
    end
  end

  describe ".daily_counts" do
    def counts = inside { described_class.daily_counts(from: day(10), to: day(30)) }

    it "antes del primer cierre, el día en que empezó se lee sin dato" do
      record(users[0], at: local(16, 10))
      record(users[1], at: local(17, 10))

      expect(counts).to eq(day(16) => nil, day(17) => 1)
    end

    it "junta los días cerrados con los que aún no se cerraron" do
      record(users[0], at: local(16, 10))
      record(users[0], at: local(17, 10))
      close(at: local(18, 1, 20))
      users.each { |user| record(user, at: local(18, 10)) }

      expect(counts).to eq(day(16) => nil, day(17) => 1, day(18) => 3)
    end

    it "antes del despliegue no hay días" do
      expect(counts).to eq({})
    end
  end
end
