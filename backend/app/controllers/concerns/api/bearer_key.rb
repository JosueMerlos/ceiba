module Api
  # `Authorization: Bearer <API key>`. Its own filter, ahead of the rest: it also has to run on the public routes, which
  # skip `authenticate!`. A key enters NO action unless the controller says so.
  #
  #   accepts_api_key! only: %i[index create]
  module BearerKey
    extend ActiveSupport::Concern

    included do
      class_attribute :api_key_actions, instance_writer: false, default: [].freeze

      before_action :authenticate_api_key!
    end

    class_methods do
      def accepts_api_key!(only:)
        self.api_key_actions = (api_key_actions + Array(only).map(&:to_s)).uniq.freeze
      end
    end

    private

    def authenticate_api_key!
      return unless BearerToken.present?(request)
      raise ::Identity::Unauthenticated, "No hay una sesión válida" if request.headers.key?(SupportMode::HEADER)

      principal = ::Access::ApiKeyAuthentication.call(BearerToken.from(request))
      raise ::Identity::Unauthenticated, "No hay una sesión válida" unless principal
      raise ApiKeyNotAllowed unless api_key_actions.include?(action_name)

      ::Access::ApiKeyAuthentication.record_use(principal)
      Current.principal = principal
    end
  end
end
