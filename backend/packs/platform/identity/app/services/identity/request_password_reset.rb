module Identity
  # Does the same work whether or not the address has an account: one lookup and one job.
  module RequestPasswordReset
    def self.call(email:)
      PasswordResetJob.perform_async(User.find_by(email:)&.id)
    end
  end
end
