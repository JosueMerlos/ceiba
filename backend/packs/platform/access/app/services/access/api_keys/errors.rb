module Access
  module ApiKeys
    module Errors
      Base = Class.new(StandardError)
      LimitReached = Class.new(Base)
      NotRotatable = Class.new(Base)
    end
  end
end
