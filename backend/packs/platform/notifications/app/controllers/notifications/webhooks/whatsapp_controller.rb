module Notifications
  module Webhooks
    # The WhatsApp (Meta Cloud API) webhook, anonymous by design: Meta proves itself with the HMAC-SHA256 of the exact body
    # (X-Hub-Signature-256, keyed with the app secret). A signed POST is only stored, one row per message or status, and
    # processed by WhatsappInboundJob, so Meta gets its 200 fast and a redelivery is a no-op. Nothing here knows the tenant.
    class WhatsappController < ::Api::BaseController
      SIGNATURE_PREFIX = "sha256=".freeze

      skip_authentication!
      skip_authorization!(reason: "webhook de Meta: no hay principal; el POST exige la firma HMAC del cuerpo con el app secret y el GET el verify token", only: %i[show create])

      # GET: Meta's subscription check echoes hub.challenge only for our verify token.
      def show
        raise WebhookVerificationFailed unless params["hub.mode"] == "subscribe" && secure_compare(params["hub.verify_token"].to_s, settings.verify_token)

        render plain: params["hub.challenge"].to_s
      end

      def create
        body = request.raw_post
        verify_signature!(body)
        WhatsappInbound.store(parse(body))
        head :ok
      end

      private

      def verify_signature!(body)
        expected = SIGNATURE_PREFIX + OpenSSL::HMAC.hexdigest("SHA256", settings.app_secret, body)
        return if secure_compare(request.headers["X-Hub-Signature-256"].to_s, expected)

        # The request id is enough to correlate; the body carries the customer's phone and text.
        Rails.logger.warn({ msg: "whatsapp.webhook.signature_invalid", request_id: request.request_id }.to_json)
        raise WebhookSignatureInvalid
      end

      def parse(body)
        JSON.parse(body)
      rescue JSON::ParserError
        raise ActionController::BadRequest
      end

      def secure_compare(given, expected) = ActiveSupport::SecurityUtils.secure_compare(given, expected)

      def settings = WhatsappSettings.current
    end
  end
end
