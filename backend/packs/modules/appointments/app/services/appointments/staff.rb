module Appointments
  # Write use cases for the people who attend and the places they attend in: professionals, the branches they are assigned
  # to and the services they perform, resources, weekly hours and absences. Each one is transactional and audited with
  # before/after. The trail holds ids and operational fields only: the linked user is an id (never an email), the professional's
  # display name is recorded as a staff work name, and an absence's free-text reason is never recorded.
  module Staff
    PROFESSIONAL_FIELDS = (Professional::EDITABLE + %w[archived_at]).freeze
    RESOURCE_FIELDS = (Resource::EDITABLE + %w[archived_at]).freeze
    TIME_OFF_AUDITED_FIELDS = %w[owner_type professional_id resource_id starts_at ends_at].freeze

    # Anything archived (professional, resource or service) is read-only history: no write path may touch what hangs from it
    # (base: archived). Owners that cannot be archived (a branch) pass.
    def self.reject_archived!(owner)
      return unless owner.try(:archived?)

      owner.errors.add(:base, :archived)
      raise ActiveRecord::RecordInvalid, owner
    end

    # Archiving needs an agenda with nothing still owed: finished, cancelled and settled appointments are history and stay.
    def self.reject_upcoming!(appointments)
      upcoming = appointments.unfinished_at(Time.current)
      count = upcoming.count
      return if count.zero?

      next_starts_at, next_branch_id = upcoming.order(:starts_at, :id).pick(:starts_at, :branch_id)
      raise HasUpcomingAppointments.new(upcoming_count: count, next_starts_at:, next_branch_id:)
    end

    # Archives `record` unless it already is, refusing while `appointments` still has some to happen. `booking_lock` is the
    # lock a booking of this record takes: it goes first, so a booking in flight finishes (and is counted) or sees the
    # archive. Then the row: the other order deadlocks with the booking's INSERT, which holds the row's key-share lock under
    # that lock. The re-read may change the lock's key, so it is taken again; a lock already held is taken at no cost.
    def self.archive!(record, appointments:, action:, metadata: {}, &booking_lock)
      # A savepoint: a deadlock rolls back only it, so an enclosing transaction stays usable. The request's own transaction
      # still rolls back when the conflict propagates as a 409.
      ApplicationRecord.transaction(requires_new: true) do
        booking_lock.call
        record.lock!
        booking_lock.call
        unless record.archived?
          reject_upcoming!(appointments)
          record.archived_at = Time.current
          SaveAudited.call(record, action:, fields: %w[archived_at], metadata:)
        end
        record
      end
    rescue ActiveRecord::Deadlocked => error
      # Outside the savepoint, which the failed statement already rolled back. Rare given the lock order: a trace, ids only.
      Rails.error.report(error, handled: true, context: { action:, record_id: record.id })
      raise ArchiveConflict
    end

    # Brings an archived record back. The row is locked and re-read before deciding, so a concurrent archive and restore
    # cannot both audit from a stale view.
    def self.restore!(record, action:, metadata: {})
      ApplicationRecord.transaction do
        record.lock!
        next record unless record.archived?

        record.archived_at = nil
        SaveAudited.call(record, action:, fields: %w[archived_at], metadata:)
      end
    end
  end
end
