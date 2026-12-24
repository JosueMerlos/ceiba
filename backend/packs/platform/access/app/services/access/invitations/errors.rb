module Access
  module Invitations
    # Rendered as problem+json by the codes registered in config/initializers/api_errors.rb.
    module Errors
      class Error < StandardError; end

      AlreadyPending = Class.new(Error)
      MembershipExists = Class.new(Error)
      NotPending = Class.new(Error)
      Busy = Class.new(Error)
      NotFound = Class.new(Error)
      Expired = Class.new(Error)
      Revoked = Class.new(Error)
      Accepted = Class.new(Error)
      AccountExists = Class.new(Error)
      EmailMismatch = Class.new(Error)
      OwnerExists = Class.new(Error)
      TotpInvalid = Class.new(Error)
    end
  end
end
