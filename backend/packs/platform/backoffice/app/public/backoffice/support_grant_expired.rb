module Backoffice
  # The one answer to every reason a support session no longer works.
  class SupportGrantExpired < StandardError
    def initialize(message = "El acceso de soporte terminó") = super
  end
end
