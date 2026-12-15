module Appointments
  # System job (no organization), every 5 minutes: enqueues one ReminderScanOrganizationJob per active organization, each
  # in its own tenant context and with the same scan instant, so a busy queue does not shift the reminder windows.
  class ReminderScanJob
    include Sidekiq::Job

    sidekiq_options queue: "default", tenant: false

    def perform
      at = Time.current.utc.iso8601
      Tenancy::Directory.active_organization_ids.each do |organization_id|
        ReminderScanOrganizationJob.set("organization_id" => organization_id).perform_async(at)
      end
    end
  end
end
