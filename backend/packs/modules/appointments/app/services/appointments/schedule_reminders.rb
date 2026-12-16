module Appointments
  # Requests the reminders due now for one company, per the `reminders` setting (kind + minutes before the start). An
  # appointment is due for a kind when it starts within ± WINDOW of `now + offset`, is still upcoming, belongs to an active
  # customer, was booked (origin of its reschedule chain) after the customer's history restarted, and has no dispatch of that
  # kind yet. The dispatch row and the request share a savepoint: a unique violation means another scanner got there first.
  # Each reminder carries a new signed link to the customer's page. The appointment's state is checked again when sending
  # (NotificationGuard). Must run inside a tenant context.
  class ScheduleReminders
    WINDOW = 5.minutes
    TEMPLATE = "appointment_reminder".freeze
    PURPOSE = "appointment_reminders".freeze

    def self.call(...) = new(...).call

    def initialize(company:, now:)
      @company = company
      @now = now
    end

    def call
      reminders = Modules.settings_for(:appointments, company: @company).fetch("reminders")
      reminders.each { |reminder| due(reminder).each { request(it, ReminderDispatch.reminder_kind(reminder["kind"])) } }
    end

    private

    def due(reminder)
      center = @now + reminder["offset_minutes"].minutes
      candidates = Appointment.where(company_id: @company.id, branch_id: branch_ids, status: Appointment::UPCOMING_STATUSES,
                                     starts_at: (center - WINDOW)..(center + WINDOW))
                              .where(Appointment.arel_table[:starts_at].gt(@now))
                              .where.not(already_dispatched(ReminderDispatch.reminder_kind(reminder["kind"])).arel.exists)
                              .to_a
      reachable(candidates)
    end

    # Correlated per candidate, so it rides the (appointment, kind) unique index instead of the company's whole history.
    def already_dispatched(kind)
      dispatches = ReminderDispatch.arel_table
      ReminderDispatch.where(company_id: @company.id, kind:).where(dispatches[:appointment_id].eq(Appointment.arel_table[:id])).select(1)
    end

    def reachable(candidates)
      starts = Customers::Lookup.active_history_starts(ids: candidates.map(&:customer_id).uniq, company: @company)
      active = candidates.select { starts.key?(it.customer_id) }
      booked_at = Appointment.booked_at_by_id(active.select { starts[it.customer_id] }.map(&:id))
      active.reject { Appointment.before_history?(booked_at[it.id], starts[it.customer_id]) }
    end

    # Per branch, so the lookup rides the (organization_id, branch_id, starts_at) index.
    def branch_ids = @branch_ids ||= Tenancy::Directory.branches.where(company_id: @company.id).pluck(:id)

    def request(appointment, kind)
      key = ReminderDispatch.key_for(appointment.id, kind)
      ApplicationRecord.transaction(requires_new: true) do
        ReminderDispatch.create!(company_id: @company.id, appointment_id: appointment.id, kind:, idempotency_key: key)
        manage_token = ManageLink.issue!(appointment:, origin: ManageLink::MESSAGE, now: @now)
        Notifications.deliver(template: TEMPLATE, company: @company, customer: appointment.customer_id, purpose: PURPOSE, idempotency_key: key,
                              data: MessageData.call(appointment:, kind: :reminder, now: @now, manage_token:))
      end
    rescue ActiveRecord::RecordNotUnique
      nil
    rescue StandardError => error
      # One broken appointment must not stop the company's other reminders: report it (ids only) and move on.
      Rails.error.report(error, handled: true, context: { company_id: @company.id, appointment_id: appointment.id, kind: })
    end
  end
end
