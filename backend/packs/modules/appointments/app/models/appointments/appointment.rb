module Appointments
  # A booked slot of a professional at a branch. TENANT table. It has no business validations: the database constraints guard
  # the agenda and creating appointments is the job of a booking use case, not of the model.
  class Appointment < ApplicationRecord
    # Only these statuses give the slot back; every other one (including no_show and completed) still occupies the agenda.
    RELEASING_STATUSES = %w[cancelled rescheduled].freeze
    # The customer showed up: the outcome that counts as a visit.
    ATTENDED_STATUSES = %w[completed checked_in].freeze

    # Still to happen: booked or confirmed. Anything else that lies in the future (checked in, cancelled) is already settled.
    UPCOMING_STATUSES = %w[scheduled confirmed].freeze

    SOURCES = %w[panel public_booking].freeze

    # Closed lists, mirrored by CHECKs: who cancelled and why are codes, never free text.
    CANCELLED_BY = %w[staff customer system].freeze
    CANCELLATION_REASONS = %w[customer_request professional_unavailable business_decision other].freeze

    acts_as_tenant :organization, class_name: "Tenancy::Organization"

    NOTES_MAX_LENGTH = 500

    # Free text that may reveal something private.
    encrypts :notes

    belongs_to :resource, class_name: "Appointments::Resource", optional: true
    has_many :services_snapshot, -> { order(:position) }, class_name: "Appointments::AppointmentService", inverse_of: :appointment, dependent: nil

    scope :blocking, -> { where.not(status: RELEASING_STATUSES) }
    # Half-open: a blocking interval that ends exactly at `from`, or starts exactly at `to`, does not overlap.
    scope :overlapping, ->(from, to) { where("blocks_from < ? AND blocks_to > ?", to, from) }
    # A reschedule is a new row: CHAIN walks `rescheduled_from` from an appointment back to the first booking. UNION (not ALL)
    # stops the walk if a bad data fix ever closes a loop.
    CHAIN = <<~SQL.squish.freeze
      WITH RECURSIVE chain(id, rescheduled_from_id, created_at, source) AS (
        SELECT appointments.id, appointments.rescheduled_from_id, appointments.created_at, appointments.source
        UNION
        SELECT earlier.id, earlier.rescheduled_from_id, earlier.created_at, earlier.source
        FROM appointments earlier JOIN chain ON earlier.id = chain.rescheduled_from_id
      )
    SQL
    # When the original booking was made: every move is created after the one it replaces, so the earliest creation.
    BOOKED_AT = "(#{CHAIN} SELECT MIN(chain.created_at) FROM chain)".freeze
    # Channel of the original booking: a move has the channel of whoever moved it. The chain is walked only for moved rows.
    ORIGIN_SOURCE = "CASE WHEN appointments.rescheduled_from_id IS NULL THEN appointments.source " \
                    "ELSE (#{CHAIN} SELECT chain.source FROM chain WHERE chain.rescheduled_from_id IS NULL) END".freeze
    # The first booking itself, which names the whole chain.
    ORIGIN_ID = "CASE WHEN appointments.rescheduled_from_id IS NULL THEN appointments.id " \
                "ELSE (#{CHAIN} SELECT chain.id FROM chain WHERE chain.rescheduled_from_id IS NULL) END".freeze
    private_constant :CHAIN, :BOOKED_AT, :ORIGIN_SOURCE, :ORIGIN_ID

    def self.origin_id = Arel.sql(ORIGIN_ID)

    # Whether the appointment, or any it was moved from, is among `ids` (a relation that selects appointment ids).
    def self.in_chain_condition(ids)
      list = ids.to_sql
      Arel.sql("CASE WHEN appointments.rescheduled_from_id IS NULL THEN appointments.id IN (#{list}) " \
               "ELSE EXISTS (#{CHAIN} SELECT 1 FROM chain WHERE chain.id IN (#{list})) END")
    end

    def self.booked_online_condition = Arel::Nodes::Grouping.new(Arel.sql(ORIGIN_SOURCE)).eq("public_booking")
    # The same, for original bookings only (not moved ones): their own channel is the origin, with no chain to walk.
    def self.originally_online_condition = arel_table[:source].eq("public_booking")
    # A booking still holds or held its time: neither cancelled nor moved away.
    def self.booking_condition = arel_table[:status].not_in(RELEASING_STATUSES)

    # A customer's appointments at ONE branch: what the profile's history and figures read. `since` hides what was booked
    # before the customer was restored, also once moved: the phone number may have belonged to someone else.
    scope :of_customer_at, ->(branch, customer_id, since: nil) {
      scope = where(company_id: branch.company_id, branch_id: branch.id, customer_id:)
      since ? scope.where("#{BOOKED_AT} >= ?", since) : scope
    }
    # { id => when its booking was made (the origin of its reschedule chain) } for the given appointments.
    def self.booked_at_by_id(ids) = ids.empty? ? {} : where(id: ids).pluck(:id, Arel.sql(BOOKED_AT)).to_h

    # Still going to happen: an upcoming status and not started yet.
    def upcoming_at?(now) = UPCOMING_STATUSES.include?(status) && starts_at > now

    # Booked (origin of the chain) before the customer's history restarted: it may belong to whoever had the phone before.
    def self.before_history?(booked_at, since) = since.present? && booked_at < since

    # The ONE rule for "upcoming" and "past", as conditions, so the customer's lists and figures can never disagree. They
    # split the non-rescheduled appointments (the new one already counts) and an appointment starting exactly at `now` is past.
    # Arel nodes rather than SQL strings: the figures reuse them inside `COUNT(*) FILTER (WHERE …)`.
    def self.upcoming_condition(now) = arel_table[:status].in(UPCOMING_STATUSES).and(arel_table[:starts_at].gt(now))
    def self.past_condition(now) = arel_table[:status].not_eq("rescheduled").and(upcoming_condition(now).not)

    scope :upcoming_at, ->(now) { where(upcoming_condition(now)) }
    scope :past_at, ->(now) { where(past_condition(now)) }
    # Still owed to a customer: an upcoming status and not over yet, so one already started without check-in counts. Only
    # what keeps a professional or resource from being archived reads it; the customer's lists keep `upcoming_at`.
    # `blocks_to > now` adds nothing (a CHECK keeps blocks_to >= ends_at) but lets the partial indexes by owner and blocks_to
    # skip the owner's whole history.
    scope :unfinished_at, ->(now) { where(status: UPCOMING_STATUSES).where(arel_table[:ends_at].gt(now)).where(arel_table[:blocks_to].gt(now)) }
  end
end
