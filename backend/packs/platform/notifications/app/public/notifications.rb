# Platform notifications: modules ask for a message with one call and the platform picks the channels, applies the
# company's template and branding, checks consent, deduplicates and logs every delivery.
#
#   ApplicationRecord.transaction do
#     Notifications.deliver(template: "appointment_confirmation", company:, customer: appointment.customer_id,
#                           data: { "when_short" => ... }, purpose: "appointment_confirmation",
#                           idempotency_key: "appointment:#{appointment.id}:confirmation")
#   end
module Notifications
  # Records one delivery per channel that has the template and, for each one that can go out, requests its sending
  # through the outbox (the send runs after the commit). Returns [Notifications::DeliveryResult], one per channel.
  #
  # - Needs a tenant context and an open transaction (Notifications::NotInTransaction otherwise).
  # - `company:` the company (responds to `id`); `customer:` the customer's id, which must be an active customer of it
  #   (Notifications::UnknownCustomer otherwise).
  # - `purpose:` one of Notifications::Purposes; when it requires consent and the channel has none, that channel's delivery is
  #   `skipped_no_consent`. A customer with no address on a channel gets `skipped_no_address` there.
  # - `idempotency_key:` unique per company and channel: calling again returns the existing deliveries and sends nothing new.
  #   The same key for another customer, template or purpose raises Notifications::IdempotencyKeyReused.
  # - `data:` the template's {{variables}} (string keys) plus the optional blocks "details", "action", "note",
  #   "unsubscribe_url" and "contact_line". The platform adds "company_name" and "customer_first_name".
  def self.deliver(template:, company:, customer:, data:, purpose:, idempotency_key:)
    Deliver.call(template:, company:, customer:, data:, purpose:, idempotency_key:)
  end
end
