module Events
  # Outbox lag: how many events wait and how old the oldest is. If the relay stops, the age grows without bound.
  # Events::OutboxLagAlert subscribes to the `outbox_lag.events` notification and reports to Sentry above the threshold;
  # a key=value log line is also written.
  module OutboxLag
    module_function

    def measure
      pending, oldest = ApplicationRecord.uncached do
        ApplicationRecord.connection.select_all("SELECT pending, oldest_occurred_at FROM cross_tenant_outbox_lag()").cast_values.first
      end

      { pending:, oldest_age_seconds: oldest ? (Time.current - oldest).to_i : 0 }
    end

    def report
      measurement = measure
      ActiveSupport::Notifications.instrument("outbox_lag.events", measurement)
      Rails.logger.info("events.outbox_lag pending=#{measurement[:pending]} oldest_age_seconds=#{measurement[:oldest_age_seconds]}")
      measurement
    end
  end
end
