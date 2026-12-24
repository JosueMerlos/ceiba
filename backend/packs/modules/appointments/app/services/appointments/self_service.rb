module Appointments
  # What a customer does from the signed link of ONE appointment: cancel or move it while the company's cancellation window
  # is open, and withdraw or grant again each reminder channel. Every action runs on that appointment only, signed by the
  # link (Access::Principal::PublicToken) in the audit trail. Must run inside a writable tenant context.
  #
  # A link works once: requests with this or another link of the same appointment queue on the appointment's row lock, and
  # the losers get the same "invalid link" as any other, never the conflict of a lost transition. The window limits the customer's own
  # channel, not the staff (Cancel and Reschedule do not check it).
  module SelfService
    REMINDERS_PURPOSE = "appointment_reminders".freeze
    REMINDER_CHANNELS = %w[whatsapp email].freeze

    class OutsideWindow < StandardError
      def initialize(msg = "Fuera de la ventana para cambiar o cancelar la cita") = super
    end

    # Cancelling stays possible in a suspended organization; moving would be booking again, which is closed.
    class OrganizationSuspended < StandardError
      def initialize(msg = "La organización está suspendida") = super
    end

    Rescheduled = Data.define(:appointment, :token)

    module_function

    # Until when the customer may change or cancel `appointment` themselves.
    def changeable_until(appointment)
      company = Tenancy::Directory.company!(appointment.company_id)
      appointment.starts_at - Modules.settings_for(:appointments, company:).fetch("cancellation_window_hours").hours
    end

    # Moving is booking again through the public channel: the company and the appointment's branch must take bookings.
    def reschedulable?(company, branch)
      !suspended?(company) && PublicAvailability::Gate.open_company?(company) && PublicAvailability::Gate.branch_open?(company, branch)
    end

    def cancel(token:, now: Time.current)
      act(token, now) do |appointment, actor|
        Cancel.call(appointment:, reason: "customer_request", cancelled_by: "customer", actor:, now:)
      end
    end

    # `professional_id`: the appointment's professional, or the one of the slot picked with "anyone". The new appointment is
    # booked through the public channel (the customer's booking window) and gets its confirmation with a new link; the one
    # returned here is for the page that made the move, with the same origin as the link used.
    def reschedule(token:, starts_at:, professional_id:, now: Time.current)
      act(token, now) do |appointment, actor|
        company = Tenancy::Directory.company!(appointment.company_id)
        branch = Tenancy::Directory.branch!(appointment.branch_id, company_id: company.id)
        raise OrganizationSuspended if suspended?(company)
        raise PublicAvailability::Closed unless reschedulable?(company, branch)

        professional = Professional.assigned_to(branch).find_by(id: professional_id) || raise(ManageLink::Invalid)
        moved = Reschedule.call(appointment:, company:, branch:, starts_at:, professional: Availability::ProfessionalChoice.of(professional),
                                source: "public_booking", actor:, now:)
        ReminderDispatch.record_confirmation!(moved, email_given: confirmation_email_given?(appointment))
        Rescheduled.new(appointment: moved, token: ManageLink.issue!(appointment: moved, origin: token.origin, now:))
      end
    end

    # Only a link sent to the customer's own channel may touch their reminders: the booking response proves no more than
    # knowing a phone, and a third party must never undo a withdrawal. It does not use the link up.
    def set_reminder(token:, channel:, enabled:, evidence: {}, now: Time.current)
      raise ArgumentError, "unknown reminder channel: #{channel}" unless REMINDER_CHANNELS.include?(channel)
      raise ManageLink::Invalid unless token.reaches_customer? && ManageLink.usable?(token, now:)

      company = Tenancy::Directory.company!(token.company_id)
      customer = Appointment.where(company_id: company.id).find(token.appointment_id).customer_id
      arguments = { company:, customer:, purpose: REMINDERS_PURPOSE, channel:, source: "self_service",
                    evidence: { actor_id: token.id, **evidence.to_h.symbolize_keys.slice(:ip, :user_agent) } }
      enabled ? Notifications::Consent.grant(**arguments) : Notifications::Consent.revoke(**arguments)
    rescue Notifications::UnknownCustomer
      raise ManageLink::Invalid
    end

    def act(token, now)
      ApplicationRecord.transaction(requires_new: true) do
        # Appointment first, then its links: the order every transition takes (it revokes the links while holding the
        # appointment). Locking the link first deadlocks against another link of the same appointment or the staff.
        appointment = Appointment.lock.find(token.appointment_id)
        raise ManageLink::Invalid unless ManageLink.usable?(token, now:)
        raise OutsideWindow if now > changeable_until(appointment)

        ManageLink.consume!(token, now:)
        yield appointment, Access::Principal::PublicToken.new(id: token.id, appointment_id: token.appointment_id)
      end
    rescue InvalidTransition
      # Another request (this link, or another door) changed the appointment after the link was read.
      raise ManageLink::Invalid
    end

    def suspended?(company) = Tenancy::Directory.organization!(company.organization_id).suspended?

    def confirmation_email_given?(appointment)
      ReminderDispatch.find_by(appointment_id: appointment.id, kind: ReminderDispatch::CONFIRMATION)&.email_given || false
    end
    private_class_method :act, :suspended?, :confirmation_email_given?
  end
end
