module Appointments
  # The advisory locks that serialize everything deciding what can be booked: the booking itself and archiving whom or what it
  # books. Whoever takes them takes them in this order (person, then resource kind), inside a transaction, so two writers can
  # never wait on each other; they are held until the outermost transaction ends, so whoever waits reads the winner's rows.
  # The keys carry the organization so two tenants never contend for (or collide on) the same lock.
  module BookingLocks
    module_function

    # The person, not the record: the same user may be a professional in several companies of the group.
    def person(professional) = acquire("appointments.person:#{professional.organization_id}:#{professional.user_id || professional.id}")

    def resource_kind(organization_id:, branch_id:, kind:) = acquire("appointments.resource:#{organization_id}:#{branch_id}:#{kind}")

    def acquire(name)
      ApplicationRecord.connection.select_value("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", "Appointments::BookingLocks", [ name ])
    end
  end
end
