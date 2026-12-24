module Backoffice
  # The only way to create an operator: the console. The second factor is enrolled by the person at first sign-in, so this
  # never accepts a secret.
  module CreateStaff
    def self.call(email:, full_name:, password:)
      Staff.create!(email:, full_name:, password:)
    end
  end
end
