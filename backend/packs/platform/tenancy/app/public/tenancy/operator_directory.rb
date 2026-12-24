module Tenancy
  # EVERY organization, for the platform operator's listing: kept apart from Directory so that what serves the panel never
  # offers "all of them". Only the root table, readonly.
  module OperatorDirectory
    module_function

    def organizations = Organization.readonly
  end
end
