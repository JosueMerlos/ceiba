module Backoffice
  # Sidekiq Web and Flipper UI as Rack apps. The API has no Rack session, and both tools need one (language, CSRF token):
  # each mount gets its own, with a cookie scoped to its path. Who may reach them is the routes' constraint.
  module Console
    CLOUD_UPLOAD_PATH = %r{\A/settings/cloud/?\z}

    class << self
      def sidekiq
        require "rack/session"
        require "sidekiq/web"
        # Profiles are never uploaded to a third party.
        ::Sidekiq::Web.configure { |config| config[:profile_store_url] = nil }

        with_session(OperatorTools::SIDEKIQ, ::Sidekiq::Web)
      end

      def flipper
        require "rack/session"
        require "flipper/ui"
        ::Flipper::UI.configure do |config|
          config.fun = false
          config.cloud_recommendation = false
          config.version_check_enabled = false
        end

        with_session(OperatorTools::FLIPPER, without_cloud_upload(attributed(::Flipper::UI.app)))
      end

      private

      # Gives Flipper UI, for this request only, an adapter that records changes under the operator who makes them.
      def attributed(app)
        lambda do |env|
          request = ActionDispatch::Request.new(env)
          operator = CurrentSession.resolve(request.cookies[CurrentSession.cookie.name], touch: false)
          next [ 404, {}, [] ] unless operator

          Api::RequestMetadata.capture(request)
          env["flipper"] = ::Flipper.new(AuditedFlags.new(::Flipper.adapter, staff_id: operator.principal.id))
          app.call(env)
        end
      end

      # Flipper UI can send every flag to its hosted service.
      def without_cloud_upload(app)
        lambda do |env|
          CLOUD_UPLOAD_PATH.match?(env["PATH_INFO"]) ? [ 404, {}, [] ] : app.call(env)
        end
      end

      def with_session(path, app)
        secret = Rails.application.key_generator.generate_key("ceiba/backoffice/console_session", 64).unpack1("H*")
        secure = Rails.configuration.x.auth.secure_cookies
        name = "ceiba_console#{path.tr('/', '_')}"

        Rack::Builder.new do
          use Rack::Session::Cookie, key: name, path:, secrets: [ secret ], httponly: true, same_site: :strict, secure: secure
          run app
        end.to_app
      end
    end
  end
end
