module Notifications
  # A template asks for a {{variable}} the caller's data does not bring.
  class TemplateDataMissing < Error
    def initialize(name) = super("Falta el dato #{name.inspect} que pide la plantilla")
  end
end
