module Notifications
  # The customer is not an active customer of the given company (unknown, malformed, archived or of another company).
  class UnknownCustomer < Error
    def initialize(msg = "El cliente no es un cliente activo de la empresa") = super
  end
end
