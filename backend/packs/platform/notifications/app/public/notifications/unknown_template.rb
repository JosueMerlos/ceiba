module Notifications
  # No channel has a template with that key, neither the company's own nor the platform default.
  class UnknownTemplate < Error
    def initialize(key) = super("No hay plantilla #{key.inspect} para ningún canal")
  end
end
