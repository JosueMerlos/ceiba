require "rails_helper"

# Archiving while a booking is in flight, with real COMMITs and one connection per side. The booking is held at the start of its
# INSERT (it already holds its advisory locks); the archive must wait for those same locks and then see the new appointment, so
# it refuses instead of leaving an upcoming appointment with an archived professional or resource.
RSpec.describe "Archivar mientras una reserva está en curso" do
  include ActiveSupport::Testing::TimeHelpers

  self.use_transactional_tests = false

  let!(:organization) { create(:organization) }
  let(:starts_at) { Time.utc(2026, 11, 16, 16) } # Monday, 10:00 local (America/Managua, UTC-6)

  around { |example| travel_to(Time.utc(2026, 11, 1)) { example.run } }

  after { purge_organizations([ organization ]) }

  def build_world(chair: false)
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
      resource = nil
      if chair
        create(:service_resource_requirement, service:, kind: "chair")
        resource = create(:resource, branch:, kind: "chair")
      end
      { company:, branch:, service:, professional:, resource:, customer: create(:customer, company:) }
    end
  end

  def book(world)
    Appointments::Book.call(company: world[:company], branch: world[:branch], customer_id: world[:customer].id, services: [ world[:service] ],
                            professional: Appointments::Availability::ProfessionalChoice.of(world[:professional]), starts_at:, source: "panel",
                            now: Time.current)
  end

  def in_thread(&work)
    Thread.new do
      ApplicationRecord.connection_pool.with_connection { Tenancy.with_context(organization:, &work) }
    rescue StandardError => error
      error
    end
  end

  def waiting_advisory_locks
    ApplicationRecord.connection_pool.with_connection do |connection|
      connection.select_value("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted")
    end
  end

  def wait_until(timeout: 10)
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + timeout
    sleep 0.02 until yield || Process.clock_gettime(Process::CLOCK_MONOTONIC) > deadline
  end

  # Runs the booking in its own thread, holds it at the start of its INSERT, runs `archive` in another thread while it is held
  # and releases it once the archive is waiting (or already done). Returns [booking result, archive result].
  def archive_during_booking(world, &archive)
    reached = Queue.new
    release = Queue.new
    fired = false
    subscriber = Object.new
    subscriber.define_singleton_method(:start) do |_name, _id, payload|
      next if fired || !payload[:sql].start_with?('INSERT INTO "appointments"')

      fired = true
      reached << true
      release.pop(timeout: 30)
    end
    subscriber.define_singleton_method(:finish) { |*| }
    subscription = ActiveSupport::Notifications.subscribe("sql.active_record", subscriber)

    booking = in_thread { book(world) }
    raise "the booking never reached its INSERT" unless reached.pop(timeout: 30)

    archiving = in_thread(&archive)
    wait_until { waiting_advisory_locks.positive? || !archiving.alive? }
    release << true
    [ booking.value, archiving.value ]
  ensure
    release&.push(true)
    ActiveSupport::Notifications.unsubscribe(subscription) if subscription
  end

  def stored(model, id) = with_tenant(organization) { model.find(id) }

  it "el profesional: archivar espera a la reserva, ve su cita y no archiva", :aggregate_failures do
    world = build_world
    professional_id = world[:professional].id

    booked, refused = archive_during_booking(world) do
      Appointments::Staff::ArchiveProfessional.call(professional: Appointments::Professional.find(professional_id))
    end

    expect(booked).to be_a(Appointments::Appointment)
    expect(stored(Appointments::Professional, professional_id).archived_at).to be_nil
    expect(refused).to be_a(Appointments::HasUpcomingAppointments)
      .and have_attributes(upcoming_count: 1, next_starts_at: starts_at, next_branch_id: world[:branch].id)
  end

  it "el recurso: archivar espera a la reserva, ve su cita y no archiva", :aggregate_failures do
    world = build_world(chair: true)
    resource_id = world[:resource].id

    booked, refused = archive_during_booking(world) do
      Appointments::Staff::ArchiveResource.call(resource: Appointments::Resource.find(resource_id))
    end

    expect(booked).to be_a(Appointments::Appointment).and have_attributes(resource_id:)
    expect(stored(Appointments::Resource, resource_id).archived_at).to be_nil
    expect(refused).to be_a(Appointments::HasUpcomingAppointments)
      .and have_attributes(upcoming_count: 1, next_starts_at: starts_at, next_branch_id: world[:branch].id)
  end
end
