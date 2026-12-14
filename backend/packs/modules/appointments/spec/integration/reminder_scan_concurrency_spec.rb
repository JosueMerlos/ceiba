require "rails_helper"

# Criterion 3 with real races: two scanners of the same company, each in its own thread, connection and committed
# transaction, released together by a barrier. Only the unique (appointment, kind) decides who requests each reminder.
RSpec.describe Appointments::ScheduleReminders do # rubocop:disable RSpec/SpecFilePathFormat
  describe "con escáneres solapados" do
    self.use_transactional_tests = false

    let!(:organization) { create(:organization) }
    let(:now) { Time.utc(2026, 12, 9, 21) }

    after { purge_organizations([ organization ]) }

    def build_world
      with_tenant(organization) do
        company = create(:company)
        Modules::Enable.call(company:, key: "appointments")
        appointments = [ -4, 0, 4 ].map do |minutes|
          customer = create(:customer, company:)
          Notifications::Consent.grant(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry")
          starts_at = now + 24.hours + minutes.minutes
          create(:appointment, professional: create(:professional, company:), customer:, starts_at:, ends_at: starts_at + 30.minutes, created_at: now - 3.days)
        end
        [ company, appointments ]
      end
    end

    def race(company, scanners:)
      barrier = Concurrent::CyclicBarrier.new(scanners)
      Array.new(scanners) do
        Thread.new do
          ApplicationRecord.connection_pool.with_connection do
            raise "barrier timeout" unless barrier.wait(30)

            Tenancy.with_context(organization:) { described_class.call(company:, now:) }
            :ok
          rescue StandardError => error
            error
          end
        end
      end.map(&:value)
    end

    it "dos escáneres a la vez piden cada recordatorio una sola vez, sin errores", :aggregate_failures do
      company, appointments = build_world

      results = race(company, scanners: 2)

      expect(results).to eq(%i[ok ok])
      with_tenant(organization) do
        expect(Appointments::ReminderDispatch.pluck(:appointment_id).sort).to eq(appointments.map(&:id).sort)
        expect(Notifications::Delivery.where(status: "pending").group(:idempotency_key).count.values).to all(eq(1))
        expect(Notifications::Delivery.where(status: "pending").count).to eq(3)
      end
    end
  end
end
