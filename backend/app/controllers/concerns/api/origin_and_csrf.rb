module Api
  # Origin and CSRF checks shared by the panel and the back-office. Each surface decides what a failure answers and which
  # origins are its own.
  module OriginAndCsrf
    CSRF_HEADER = "X-CSRF-Token".freeze
    SAFE_METHODS = %w[GET HEAD OPTIONS].freeze

    private

    def safe_method? = SAFE_METHODS.include?(request.request_method)

    # Defense in depth with SameSite and the CSRF token: a present Origin (or Referer) must be in `allowed`. Host headers
    # are spoofable, so unused. With neither header (curl), a missing CSRF token rejects the request anyway.
    def own_origin?(allowed)
      source = request.origin.presence || origin_from(request.referer)
      source.blank? || allowed.include?(source.downcase)
    end

    def csrf_matches?(session) = session.valid_csrf_token?(request.headers[CSRF_HEADER])

    def origin_from(referer)
      return if referer.blank?

      uri = URI.parse(referer)
      return "null" unless uri.scheme && uri.host

      port = uri.port == uri.default_port ? "" : ":#{uri.port}"
      "#{uri.scheme}://#{uri.host}#{port}"
    rescue URI::InvalidURIError
      "null"
    end
  end
end
