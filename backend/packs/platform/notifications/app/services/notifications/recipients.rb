module Notifications
  # Resolves the `customer:` id the public API receives into the customer's contact, inside the given company.
  module Recipients
    module_function

    def find!(company:, customer:) = Customers::Contact.find(id: customer, company:) || raise(UnknownCustomer)

    def active!(company:, customer:) = find!(company:, customer:).tap { |contact| raise UnknownCustomer if contact.archived }
  end
end
