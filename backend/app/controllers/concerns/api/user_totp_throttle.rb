module Api
  # Layer-2 limit of a panel user's codes, per USER and shared by every action that checks one: a stolen session must not
  # buy unlimited guesses. Fails open if Redis is down, like the login limit.
  module UserTotpThrottle
    extend ActiveSupport::Concern

    class_methods do
      def throttle_user_totp(only:)
        rate_limit to: RateLimiting.limit(:user_totp), within: RateLimiting.period(:user_totp),
          by: -> { user_totp_subject }, with: -> { render_user_totp_limited },
          store: Rack::Attack.cache.store, scope: "user_totp", only:, if: -> { Rack::Attack.enabled }
      end
    end

    private

    def user_totp_subject = Current.session&.principal&.id || request.remote_ip

    def render_user_totp_limited
      status, headers, body = RateLimiting.respond(
        request, code: "rate_limit.exceeded", retry_after: RateLimiting.period(:user_totp), limit: RateLimiting.limit(:user_totp)
      )
      headers.except("Content-Type", "Content-Length").each { |name, value| response.headers[name] = value }
      render body: body.first, status:, content_type: headers["Content-Type"]
    end
  end
end
