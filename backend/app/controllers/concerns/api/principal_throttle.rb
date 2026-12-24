module Api
  # A limit per signed-in person, counted after authenticating. Anonymous requests are not counted (they have the limits
  # per address); a support session counts for its operator. Fails open if Redis is down, like the other limits.
  module PrincipalThrottle
    extend ActiveSupport::Concern

    include ThrottledResponse

    included do
      rate_limit to: RateLimiting.limit(:principal), within: RateLimiting.period(:principal),
        by: -> { Current.principal.id }, with: -> { render_limited(:principal) },
        store: Rack::Attack.cache.store, scope: "principal", if: -> { Rack::Attack.enabled && Current.principal }
    end
  end
end
