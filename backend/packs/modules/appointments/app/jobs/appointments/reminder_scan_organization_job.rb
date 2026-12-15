module Appointments
  # The reminder scan of ONE organization (tenant job): every company with the appointments module enabled. Idempotent:
  # a repeated scan finds the dispatches already made.
  class ReminderScanOrganizationJob
    include Sidekiq::Job

    sidekiq_options queue: "default"

    def perform(at)
      now = Time.iso8601(at)
      Tenancy::Directory.companies.find_each do |company|
        ScheduleReminders.call(company:, now:) if Modules.enabled?(company, :appointments)
      end
    end
  end
end
