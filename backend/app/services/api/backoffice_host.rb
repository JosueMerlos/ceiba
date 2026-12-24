module Api
  # The one definition of "the request came in on the back-office host", used by the platform routes and by what guards
  # them.
  module BackofficeHost
    module_function

    # Reads the Host header itself: `request.host` prefers X-Forwarded-Host, which the client can forge.
    def matches?(request)
      origin = Rails.configuration.x.backoffice.origin
      return false if origin.blank?

      request.get_header("HTTP_HOST").to_s.sub(/:\d+\z/, "").casecmp?(URI.parse(origin).host)
    end
  end
end
