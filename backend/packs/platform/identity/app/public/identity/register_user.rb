module Identity
  # Creates an account, strictly: it never finds an existing one, so whoever does not know a password can never end up
  # signed in as its owner. Returns the same result as Authenticate, with the new session already open.
  #
  # Raises EmailTaken, or ActiveRecord::RecordInvalid for a missing name or a short password.
  module RegisterUser
    def self.call(email:, full_name:, password:, ip:, user_agent:, previous_token:)
      User.transaction(requires_new: true) do
        user = User.create!(email:, full_name:, password:)
        OpenSession.call(user:, ip:, user_agent:, previous_token:)
      end
    rescue ActiveRecord::RecordNotUnique
      raise EmailTaken, "Ya hay una cuenta con ese correo"
    rescue ActiveRecord::RecordInvalid => error
      raise unless error.record.errors.of_kind?(:email, :taken)

      raise EmailTaken, "Ya hay una cuenta con ese correo"
    end
  end
end
