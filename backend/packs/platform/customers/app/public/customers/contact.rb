module Customers
  # The contact data of ONE customer, for the notifications pack to reach them. It is the one exception to Lookup's rule
  # that other packs get no contact data: only the platform's delivery of messages may use it, never to show or log the
  # values. Must run inside a tenant context.
  module Contact
    Data = ::Data.define(:id, :company_id, :full_name, :phone_e164, :email, :archived)

    module_function

    # The customer `id` of `company` (archived ones included, flagged), or nil for an unknown, malformed or foreign id.
    def find(id:, company:)
      return unless id.is_a?(String) && id.match?(Lookup::UUID)

      customer = Customer.find_by(id:, company_id: company.id)
      return unless customer

      Data.new(id: customer.id, company_id: customer.company_id, full_name: customer.full_name, phone_e164: customer.phone_e164,
               email: customer.email, archived: customer.archived?)
    end
  end
end
