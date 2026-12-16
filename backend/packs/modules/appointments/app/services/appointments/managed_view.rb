module Appointments
  # What the customer sees of their appointment through its signed link: the appointment, until when they may change it,
  # what they may do now and, only with a link sent to their own channel, their reminders. Must run inside a tenant context.
  module ManagedView
    View = Data.define(:appointment, :branch, :professional, :service_names, :window_hours, :changeable_until, :can_cancel, :can_reschedule,
                       :reminders)
    # `can_cancel` is the link working inside the window; moving also needs public booking open, so it implies `can_cancel`.
    Reminders = Data.define(:phone, :offsets_minutes, :channels)

    module_function

    def call(link:, now: Time.current)
      appointment = Appointment.includes(:services_snapshot).find(link.appointment_id)
      company = Tenancy::Directory.company!(appointment.company_id)
      branch = Tenancy::Directory.branch!(appointment.branch_id, company_id: company.id)
      settings = Modules.settings_for(:appointments, company:)
      changeable_until = SelfService.changeable_until(appointment)
      changeable = ManageLink.usable?(link, now:) && now <= changeable_until

      View.new(appointment:, branch:, professional: Professional.find(appointment.professional_id),
               service_names: Service.where(id: appointment.services_snapshot.map(&:service_id)).pluck(:id, :name).to_h,
               window_hours: settings.fetch("cancellation_window_hours"), changeable_until:, can_cancel: changeable,
               can_reschedule: changeable && SelfService.reschedulable?(company, branch),
               reminders: link.reaches_customer? ? reminders_of(company, appointment.customer_id, settings) : nil)
    end

    # Only the reminders of a link that reached the customer (nil otherwise), after changing one channel.
    def reminders(link:)
      return unless link.reaches_customer?

      company = Tenancy::Directory.company!(link.company_id)
      customer_id = Appointment.where(company_id: company.id, id: link.appointment_id).pick(:customer_id)
      reminders_of(company, customer_id, Modules.settings_for(:appointments, company:))
    end

    def reminders_of(company, customer_id, settings)
      hint = Customers::Lookup.contact_hint(id: customer_id, company:)
      return unless hint

      enabled = Notifications::Consent.latest(company:, customer: customer_id, purpose: SelfService::REMINDERS_PURPOSE)
                                      .select { it.revoked_at.nil? }.map(&:channel)
      channels = SelfService::REMINDER_CHANNELS.select { it != "email" || hint.email }
      Reminders.new(phone: hint.phone, offsets_minutes: settings.fetch("reminders").map { it["offset_minutes"] },
                    channels: channels.map { { channel: it, enabled: enabled.include?(it) } })
    end
    private_class_method :reminders_of
  end
end
