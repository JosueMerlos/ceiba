module Events
  # What happens when Sidekiq gives up on a DeliverJob: the subscriber's `on_exhausted` (if any) is called with the event,
  # inside the event's tenant context and its own transaction. A job without organization, an organization or event that no
  # longer exists, or an unknown subscriber leave nothing to finalize.
  module Exhausted
    module_function

    def call(job)
      event_id, subscriber = job["args"]
      organization = job["organization_id"].presence && Tenancy::Directory.organizations_for([ job["organization_id"] ]).first
      return unless organization

      Tenancy.with_context(organization:) do
        record = OutboxEvent.find_by(id: event_id)
        subscription = record && Subscriptions.find(record.name, subscriber)
        subscription&.on_exhausted&.call(record.to_event)
      end
    end
  end
end
