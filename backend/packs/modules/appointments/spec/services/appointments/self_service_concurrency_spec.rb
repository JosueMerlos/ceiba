require "rails_helper"

# Real races: COMMIT, one thread and one connection per attempt, released at once by a barrier. The appointment's row lock,
# taken before the link's, decides who wins; the loser must see an invalid link, never the 409 of a lost transition.
RSpec.describe Appointments::SelfService do
  self.use_transactional_tests = false

  let!(:organization) { create(:organization) }
  let(:ten) { Time.utc(2026, 11, 16, 16) } # Monday, 10:00 local (America/Managua, UTC-6)
  let(:now) { Time.utc(2026, 11, 1) }

  after { purge_organizations([ organization ]) }

  def build_world
    with_tenant(organization) do
      company = create(:company)
      Modules::Enable.call(company:, key: "appointments")
      branch = create(:branch, company:)
      service = create(:service, company:, duration_minutes: 30)
      create(:weekly_schedule, branch:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
      professional = create(:professional, company:)
      create(:professional_branch_assignment, professional:, branch:)
      create(:professional_service, professional:, service:)
      create(:weekly_schedule, branch:, professional:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
      appointment = Appointments::Book.call(company:, branch:, customer_id: create(:customer, company:).id, services: [ service ],
                                            professional: Appointments::Availability::ProfessionalChoice.of(professional), starts_at: ten,
                                            source: "public_booking", now:)
      token = Appointments::ManageLink.issue!(appointment:, origin: "message", now:)
      other = Appointments::ManageLink.issue!(appointment:, origin: "booking", now:)
      { appointment:, professional:, link: Appointments::ManageLink.resolve(company:, token:),
        other_link: Appointments::ManageLink.resolve(company:, token: other) }
    end
  end

  def race(actions)
    barrier = Concurrent::CyclicBarrier.new(actions.size)
    threads = actions.map do |action|
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          raise "barrier timeout" unless barrier.wait(30)

          Tenancy.with_context(organization:) { action.call }
        rescue StandardError => error
          error
        end
      end
    end
    threads.map(&:value)
  end

  it "cancelar y reprogramar a la vez con el mismo enlace: gana uno y el otro ve el enlace inválido", :aggregate_failures do
    world = build_world
    cancel = -> { described_class.cancel(token: world[:link], now:) }
    move = -> { described_class.reschedule(token: world[:link], starts_at: ten + 1.hour, professional_id: world[:professional].id, now:) }

    results = race([ cancel, move ])

    expect(results.grep(Exception).map(&:class)).to eq([ Appointments::ManageLink::Invalid ])
    with_tenant(organization) do
      expect(Appointments::Appointment.where(rescheduled_from_id: world[:appointment].id).count + (world[:appointment].reload.status == "cancelled" ? 1 : 0)).to eq(1)
    end
  end

  it "cinco cancelaciones simultáneas con el mismo enlace: una cancela, las demás ven el enlace inválido", :aggregate_failures do
    world = build_world

    results = race(Array.new(5) { -> { described_class.cancel(token: world[:link], now:) } })

    expect(results.grep(Exception).map(&:class)).to eq([ Appointments::ManageLink::Invalid ] * 4)
    expect(with_tenant(organization) { Events::OutboxEvent.where(name: "appointments.appointment_cancelled.v1").count }).to eq(1)
  end

  # The winner's transition revokes the other link: had each request locked its own link before the appointment, the
  # winner would wait on a link held by a request waiting for the appointment (a deadlock, answered as a 500).
  it "dos enlaces distintos de la misma cita cancelan a la vez: gana uno, el otro ve el enlace inválido y no hay deadlock", :aggregate_failures do
    world = build_world

    results = race([ world[:link], world[:other_link] ].map { |link| -> { described_class.cancel(token: link, now:) } })

    expect(results.grep(Exception).map(&:class)).to eq([ Appointments::ManageLink::Invalid ])
    expect(with_tenant(organization) { Events::OutboxEvent.where(name: "appointments.appointment_cancelled.v1").count }).to eq(1)
  end
end
