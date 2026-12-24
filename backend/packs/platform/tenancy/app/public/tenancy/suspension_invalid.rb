module Tenancy
  # A suspension without a reason, or with one that is too long.
  class SuspensionInvalid < Error
    def initialize(msg = "El motivo es obligatorio y de 500 caracteres como máximo") = super
  end
end
