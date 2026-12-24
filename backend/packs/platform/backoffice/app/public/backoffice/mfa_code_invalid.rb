module Backoffice
  # Wrong, reused or unusable second-factor code. One error for all of them: it says nothing about which.
  class MfaCodeInvalid < StandardError; end
end
