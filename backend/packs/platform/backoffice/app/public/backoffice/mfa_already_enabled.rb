module Backoffice
  # Enrollment requested by an operator who already has the second factor: replacing it with only the password would
  # defeat it.
  class MfaAlreadyEnabled < StandardError; end
end
