module Api
  # The one place that decides whether a request comes with a Bearer credential. Whoever reads a cookie asks here first:
  # with a Bearer, even an empty or malformed one, no cookie is read. The scheme is case-insensitive in HTTP.
  module BearerToken
    SCHEME = /\A\s*bearer(?![^\s])/i

    def self.present?(request) = SCHEME.match?(request.authorization.to_s.scrub)

    def self.from(request) = request.authorization.to_s.scrub.sub(SCHEME, "").strip
  end
end
