module Backoffice
  class SupportOrganizationSuspended < StandardError
    def initialize(message = "No se puede abrir soporte a una organización suspendida") = super
  end
end
