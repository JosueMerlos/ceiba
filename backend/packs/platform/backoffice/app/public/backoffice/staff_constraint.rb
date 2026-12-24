module Backoffice
  # Route constraint of the tools served to operators: without a full session the route does not exist.
  module StaffConstraint
    class << self
      def matches?(request)
        return false if Api::BearerToken.present?(request)

        token = request.cookies[CurrentSession.cookie.name]
        CurrentSession.resolve(token, touch: navigation?(request)).present?
      end

      def to_s = name

      private

      # Only a person moving around renews the idle timeout: the dashboard polls and the metrics page reloads itself, and
      # neither must keep an abandoned session alive.
      def navigation?(request)
        request.get_header("HTTP_SEC_FETCH_MODE") == "navigate" && !request.path.start_with?("/sidekiq/metrics")
      end
    end
  end
end
