module Api
  # The 429 of the per-person limits (layer 2), with the same headers and body as the middleware's.
  module ThrottledResponse
    extend ActiveSupport::Concern

    private

    def render_limited(rule)
      status, headers, body = RateLimiting.respond(
        request, code: "rate_limit.exceeded", retry_after: RateLimiting.period(rule), limit: RateLimiting.limit(rule)
      )
      headers.except("Content-Type", "Content-Length").each { |name, value| response.headers[name] = value }
      render body: body.first, status:, content_type: headers["Content-Type"]
    end
  end
end
