module Customers
  # Fields match components.schemas.Customer EXACTLY. phone_e164, email and notes are personal data: they only leave through
  # the customer endpoints, which require platform.customer.read.
  class CustomerSerializer < Api::Serializer
    # Masked unless the principal says otherwise, so a caller that forgets who is asking leaks nothing.
    def self.masks_pii? = !(Current.principal.respond_to?(:masks_pii?) && !Current.principal.masks_pii?)

    attributes :id, :full_name, created_at: :iso8601, updated_at: :iso8601

    # Free text about the person, so it goes with their contact data.
    attribute(:notes) { |customer| customer.notes unless CustomerSerializer.masks_pii? }
    attribute(:phone_e164) { |customer| CustomerSerializer.masks_pii? ? PiiMask.phone(customer.phone_e164) : customer.phone_e164 }
    attribute(:email) { |customer| CustomerSerializer.masks_pii? ? PiiMask.email(customer.email) : customer.email }

    attribute(:archived_at) { |customer| customer.archived_at&.iso8601 }
  end
end
