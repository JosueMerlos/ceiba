# Appointments errors the API translates to problem+json (see Api::ErrorRegistry). `to_prepare` re-registers after every code
# reload in development.
Rails.application.config.to_prepare do
  # Each field error carries its translated message, under the use case's scope of the locale.
  field_errors = ->(scope) {
    ->(error) {
      error.errors.map do |entry|
        { field: entry[:field].to_s, code: entry[:code].to_s, message: I18n.t("appointments.#{scope}.errors.#{entry[:field]}.#{entry[:code]}") }
      end
    }
  }

  Api::ErrorRegistry.register(Appointments::Availability::InvalidRequest, status: :unprocessable_content, code: "appointments.availability_invalid",
    errors: field_errors.call("availability"))
  Api::ErrorRegistry.register(Appointments::SlotUnavailable, status: :conflict, code: "appointments.slot_unavailable")
  Api::ErrorRegistry.register(Appointments::PersonUnavailable, status: :conflict, code: "appointments.person_unavailable")
  Api::ErrorRegistry.register(Appointments::InvalidBooking, status: :unprocessable_content, code: "appointments.booking_invalid",
    errors: field_errors.call("booking"))
  Api::ErrorRegistry.register(Appointments::InvalidTransition, status: :conflict, code: "appointments.invalid_transition",
    errors: field_errors.call("transition"))
  Api::ErrorRegistry.register(Appointments::InvalidCancellation, status: :unprocessable_content, code: "appointments.cancellation_invalid",
    errors: field_errors.call("cancellation"))
  Api::ErrorRegistry.register(Appointments::ScheduleOutsideBranchHours, status: :unprocessable_content, code: "appointments.schedule_outside_branch_hours",
    errors: ->(error) {
      error.errors.map do |entry|
        message = I18n.t("appointments.schedule.errors.outside_branch_hours", day: I18n.t("appointments.schedule.weekdays")[entry[:weekday]],
                         from: entry[:starts_at_local], to: entry[:ends_at_local])
        { field: entry[:field], code: entry[:code], message: }
      end
    })
  Api::ErrorRegistry.register(Appointments::ScheduleBranchWithoutHours, status: :unprocessable_content,
    code: "appointments.schedule_branch_without_hours")
  # Any link that does not work (unknown, used, expired, revoked, another company's) is the same 404.
  Api::ErrorRegistry.register(Appointments::ManageLink::Invalid, status: :not_found, code: "public_link.invalid")
  Api::ErrorRegistry.register(Appointments::SelfService::OrganizationSuspended, status: :unprocessable_content, code: "appointments.organization_suspended")
  Api::ErrorRegistry.register(Appointments::SelfService::OutsideWindow, status: :unprocessable_content, code: "appointments.outside_window")
  # How many, when (UTC) and where the next one is, so the client can say it and open that day of the agenda; never who.
  Api::ErrorRegistry.register(Appointments::HasUpcomingAppointments, status: :unprocessable_content, code: "appointments.has_upcoming_appointments",
    details: ->(error) {
      { upcoming_count: error.upcoming_count, next_starts_at: error.next_starts_at.utc.iso8601, next_branch_id: error.next_branch_id }
    })
  Api::ErrorRegistry.register(Appointments::ArchiveConflict, status: :conflict, code: "appointments.archive_conflict")
  Api::ErrorRegistry.register(Appointments::Agenda::InvalidRequest, status: :unprocessable_content, code: "appointments.agenda_invalid",
    errors: field_errors.call("agenda"))
end
