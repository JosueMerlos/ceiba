module Access
  module Team
    module Errors
      class Error < StandardError; end

      OwnerLocked = Class.new(Error)
      NameMismatch = Class.new(Error)
      RecipientInvalid = Class.new(Error)
    end
  end
end
