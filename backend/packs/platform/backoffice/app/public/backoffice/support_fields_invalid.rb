module Backoffice
  class SupportFieldsInvalid < StandardError
    def initialize(message = "Indique qué datos quiere ver: phone_e164 o email") = super
  end
end
