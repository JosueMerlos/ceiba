module Backoffice
  # Authentication of the operator's controllers. Deny by default: every action requires a FULL session (password and
  # second factor) and answers the uniform 404 to anything else, so the surface is invisible to non-staff.
  #
  # The auth/* endpoints declare what they require (:none, :pending or :full), and only they answer 403 instead of 404 to
  # a foreign origin or a bad CSRF token:
  #
  #   platform_auth_endpoint!(only: :create, session: :none)     # login
  #   platform_auth_endpoint!(only: :create, session: :pending)  # second factor
  #
  # Filters run in order: origin, session, CSRF.
  module Authentication
    extend ActiveSupport::Concern

    SESSION_KINDS = %i[none pending full].freeze

    included do
      include ActionController::Cookies
      include Api::OriginAndCsrf

      class_attribute :platform_auth_endpoints, default: {}, instance_writer: false

      before_action :forbid_caching
      # An API key is no credential here, and with one the staff cookie is not read.
      before_action :reject_bearer
      before_action :verify_platform_origin
      before_action :authenticate_staff
      before_action :verify_platform_csrf

      rescue_from ActionController::RoutingError, with: :render_uniform_not_found
      # To the client, a spent pending session is the same as none.
      rescue_from PendingSessionSpent, with: :render_spent_session
    end

    class_methods do
      # The only way to relax the session, and the route spec keeps the exact list of actions that declare :none or :pending.
      def platform_auth_endpoint!(only:, session:)
        raise ArgumentError, "session: debe ser uno de #{SESSION_KINDS.join(', ')}" unless SESSION_KINDS.include?(session)

        self.platform_auth_endpoints = platform_auth_endpoints.merge(Array(only).to_h { [ it.to_s, session ] })
      end
    end

    private

    def forbid_caching
      response.headers["Cache-Control"] = "no-store"
    end

    def reject_bearer
      not_found! if Api::BearerToken.present?(request)
    end

    def required_session = platform_auth_endpoints.fetch(action_name, :full)

    def verify_platform_origin
      return if safe_method? || own_origin?([ Rails.configuration.x.backoffice.origin ])

      deny(::Identity::ForbiddenOrigin, "El origen de la solicitud no es el propio")
    end

    def authenticate_staff
      return if required_session == :none

      token = cookies[CurrentSession.cookie.name]
      current = required_session == :pending ? CurrentSession.resolve_pending(token) : CurrentSession.resolve(token)
      unless current
        session_rejected(token)
        not_found!
      end

      Current.session = current
      Current.principal = current.principal
    end

    # For a controller that has something to do with a cookie that no longer authenticates; the answer does not change.
    def session_rejected(_token) = nil

    def verify_platform_csrf
      return if safe_method? || required_session == :none || csrf_matches?(Current.session)

      deny(::Identity::InvalidCsrfToken, "Falta el token CSRF o no es válido")
    end

    def deny(error, message)
      raise error, message if platform_auth_endpoints.key?(action_name)

      not_found!
    end

    def not_found! = raise(uniform_not_found)

    def render_spent_session(_error) = render_uniform_not_found(uniform_not_found)

    # Outside auth/* nothing may tell the route apart from one that was never drawn: the error leaves the controller and is
    # answered, and counted by the rate limiter, the same way. auth/* reveals itself anyway (403).
    def render_uniform_not_found(error)
      return render_problem(error) if platform_auth_endpoints.key?(action_name)

      raise error
    end

    def uniform_not_found = ActionController::RoutingError.new("No route matches")
  end
end
