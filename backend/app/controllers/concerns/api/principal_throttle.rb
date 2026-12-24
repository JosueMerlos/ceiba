module Api
  # A limit per signed-in person, and a tighter one per API key, counted after authenticating. Anonymous requests are not
  # counted (they have the limits per address); a support session counts for its operator. Fails open if Redis is down,
  # like the other limits.
  module PrincipalThrottle
    extend ActiveSupport::Concern

    include ThrottledResponse

    included do
      rate_limit to: RateLimiting.limit(:principal), within: RateLimiting.period(:principal),
        by: -> { Current.principal.id }, with: -> { render_limited(:principal) },
        store: Rack::Attack.cache.store, scope: "principal", if: -> { Rack::Attack.enabled && Current.principal && !api_key_request? }
      rate_limit to: RateLimiting.limit(:api_key), within: RateLimiting.period(:api_key),
        by: -> { Current.principal.id }, with: -> { render_limited(:api_key) },
        store: Rack::Attack.cache.store, scope: "api_key", if: -> { Rack::Attack.enabled && api_key_request? }
    end

    private

    def api_key_request? = Current.principal&.kind == :api_key
  end
end
