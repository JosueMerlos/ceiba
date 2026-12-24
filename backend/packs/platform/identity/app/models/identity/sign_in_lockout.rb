module Identity
  class SignInLockout < ApplicationRecord
    self.primary_key = :email_digest
  end
end
