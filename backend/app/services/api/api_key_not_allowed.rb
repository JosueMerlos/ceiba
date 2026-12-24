module Api
  # A valid API key on a route that does not say it takes keys.
  class ApiKeyNotAllowed < StandardError
    def initialize(message = "Esta ruta no admite claves de API") = super
  end
end
