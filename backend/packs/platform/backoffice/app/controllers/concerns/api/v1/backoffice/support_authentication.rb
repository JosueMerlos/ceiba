module Api
  module V1
    module Backoffice
      # The /support/* endpoints: the support cookie plus the grant header, and CSRF on writes. They authenticate
      # themselves because they are the only writes support is allowed.
      module SupportAuthentication
        extend ActiveSupport::Concern

        included do
          skip_authentication!
        end

        private

        def authenticate_support_session!
          raise ::Identity::Unauthenticated, "No hay una sesión válida" unless request.headers.key?(::Api::SupportMode::HEADER)

          @support = ::Backoffice::SupportAccess.resolve!(cookies[::Backoffice::SupportAccess.cookie.name], request.headers[::Api::SupportMode::HEADER])
          return if safe_method? || @support.valid_csrf_token?(request.headers[::Api::OriginAndCsrf::CSRF_HEADER])

          raise ::Identity::InvalidCsrfToken, "Falta el token CSRF o no es válido"
        end
      end
    end
  end
end
