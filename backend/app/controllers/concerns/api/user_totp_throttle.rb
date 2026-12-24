module Api
  # Layer-2 limit of a panel user's codes, per USER and shared by every action that checks one: a stolen session must not
  # buy unlimited guesses. Fails open if Redis is down, like the login limit.
  module UserTotpThrottle
    extend ActiveSupport::Concern

    include ThrottledResponse

    class_methods do
      def throttle_user_totp(only:, by: -> { Current.session&.principal&.id || request.remote_ip })
        rate_limit to: RateLimiting.limit(:user_totp), within: RateLimiting.period(:user_totp),
          by:, with: -> { render_limited(:user_totp) },
          store: Rack::Attack.cache.store, scope: "user_totp", only:, if: -> { Rack::Attack.enabled }
      end
    end
  end
end
