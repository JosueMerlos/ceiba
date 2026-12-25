module Tenancy
  class NoShowBaselineInvalid < Error
    def initialize(msg = "El porcentaje debe ser un entero de 0 a 100") = super
  end
end
