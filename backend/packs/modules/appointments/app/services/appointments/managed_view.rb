module Appointments
  # What the customer sees of their appointment through its signed link: the appointment, until when they may change it,
  # what they may do now and, only with a link sent to their own channel, their reminders. Must run inside a tenant context.
  module ManagedView
    View = Data.define(:appointment, :branch, :professional, :service_names, :window_hours, :changeable_until, :can_cancel, :can_reschedule,
                       :reminders)
    Reminders = Data.define(:phone, :offsets_minutes, :channels)

    module_function

    def call(link:, now: Time.current)
      appointment = Appointment.includes(:services_snapshot).find(link.appointment_id)
      company = Tenancy::Directory.company!(appointment.company_id)
      branch = Tenancy::Directory.branch!(appointment.branch_id, company_id: company.id)
      settings = Modules.settings_for(:appointments, company:)
      changeable_until = SelfService.changeable_until(appointment)
      can_cancel = ManageLink.usable?(link, now:) && now <= changeable_until

      View.new(appointment:, branch:, professional: Professional.find(appointment.professional_id),
               service_names: Service.where(id: appointment.services_snapshot.map(&:service_id)).pluck(:id, :name).to_h,
               window_hours: settings.fetch("cancellation_window_hours"), changeable_until:, can_cancel:,
               can_reschedule: can_cancel && PublicAvailability::Gate.open_company?(company) && PublicAvailability::Gate.branch_open?(company, branch),
               reminders: link.origin == "message" ? reminders(company, appointment.customer_id, settings) : nil)
    end

    def reminders(company, customer_id, settings)
      hint = Customers::Lookup.contact_hint(id: customer_id, company:)
      return unless hint

      enabled = Notifications::Consent.latest(company:, customer: customer_id, purpose: SelfService::REMINDERS_PURPOSE)
                                      .select { it.revoked_at.nil? }.map(&:channel)
      channels = SelfService::REMINDER_CHANNELS.select { it != "email" || hint.email }
      Reminders.new(phone: hint.phone, offsets_minutes: settings.fetch("reminders").map { it["offset_minutes"] },
                    channels: channels.map { { channel: it, enabled: enabled.include?(it) } })
    end
    private_class_method :reminders
  end
end
