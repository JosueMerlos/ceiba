module Access
  module ApiKeys
    module Errors
      Base = Class.new(StandardError)
      LimitReached = Class.new(Base)
      NotRotatable = Class.new(Base)
      # Whoever leaves behind a credential that never expires has to have the second factor on.
      TwoFactorRequired = Class.new(Base)
    end
  end
end
