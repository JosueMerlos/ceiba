module Identity
  class UserTotpCredential < ApplicationRecord
    self.primary_key = "user_id"

    encrypts :secret
  end
end
