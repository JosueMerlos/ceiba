module Backoffice
  # Another request already used the pending session while this one was verifying its code.
  class PendingSessionSpent < StandardError; end
end
