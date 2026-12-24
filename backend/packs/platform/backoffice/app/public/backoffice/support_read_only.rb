module Backoffice
  class SupportReadOnly < StandardError
    def initialize(message = "En modo soporte solo se puede leer") = super
  end
end
