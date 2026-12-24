module Identity
  # Who cannot sign in without a second factor. Identity does not know roles: whoever does registers the answer at boot.
  module SecondFactorRequirement
    class << self
      attr_accessor :resolver

      # Raises when nothing is registered: a missing answer must never read as "not needed".
      def required?(user_id)
        raise "no second factor requirement is registered" unless resolver

        resolver.call(user_id)
      end
    end
  end
end
