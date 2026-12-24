module Customers
  # The requested contact fields of one customer of the active organization, unmasked. Callers record the access first.
  module RevealContact
    FIELDS = %i[phone_e164 email].freeze

    def self.call(customer_id:, fields:)
      customer = Customer.find(customer_id)
      FIELDS.select { fields.include?(it.to_s) }.to_h { [ it, customer.public_send(it) ] }
    end
  end
end
