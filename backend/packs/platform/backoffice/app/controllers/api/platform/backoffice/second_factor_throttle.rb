module Api
  module Platform
    module Backoffice
      # Layer-2 limit of the second factor, per OPERATOR: a stolen password must not buy unlimited code guesses by
      # logging in again or changing IP. Fails open if Redis is down, like the login limit.
      module SecondFactorThrottle
        extend ActiveSupport::Concern

        class_methods do
          def throttle_second_factor(only:)
            rate_limit to: RateLimiting.limit(:platform_mfa_staff), within: RateLimiting.period(:platform_mfa_staff),
              by: -> { Current.session.record.staff_id }, with: -> { render_second_factor_limited },
              store: Rack::Attack.cache.store, scope: "platform_mfa_staff", only:, if: -> { Rack::Attack.enabled }
          end
        end

        private

        def render_second_factor_limited
          status, headers, body = RateLimiting.respond(
            request, code: "rate_limit.exceeded", retry_after: RateLimiting.period(:platform_mfa_staff),
            limit: RateLimiting.limit(:platform_mfa_staff)
          )
          headers.except("Content-Type", "Content-Length").each { |name, value| response.headers[name] = value }
          render body: body.first, status:, content_type: headers["Content-Type"]
        end
      end
    end
  end
end
