module Identity
  # One link to set a new password: single use, one hour.
  class PasswordReset < ApplicationRecord
    include SingleUseToken

    TTL = 1.hour
    self.spent_column = :used_at
  end
end
