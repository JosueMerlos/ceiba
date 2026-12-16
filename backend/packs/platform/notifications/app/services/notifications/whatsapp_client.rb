require "net/http"

module Notifications
  # Thin client of the Meta Cloud API messages endpoint, on the standard library's Net::HTTP with short timeouts and the
  # Graph API version pinned. A refusal that retrying will not change raises DeliveryFailed("whatsapp_<code>"); anything
  # else (rate limits, 5xx, timeouts, an expired token) raises RetryableError so the delivery is retried. In sandbox mode
  # nothing is sent: the send is logged without the phone or the message.
  class WhatsappClient
    class RetryableError < StandardError; end

    OPEN_TIMEOUT = 3
    READ_TIMEOUT = 10
    # Throttling and temporary Meta-side codes: the same message can go through later.
    RETRYABLE_CODES = [ 4, 80_007, 130_429, 131_000, 131_016, 131_048, 131_056, 133_004 ].freeze
    NETWORK_ERRORS = [ Net::OpenTimeout, Net::ReadTimeout, Timeout::Error, SocketError, SystemCallError, OpenSSL::SSL::SSLError, EOFError ].freeze

    def initialize(settings: WhatsappSettings.current)
      @settings = settings
    end

    # Buttons go in the template's order: its quick replies first, then its URL buttons.
    def send_template(to:, name:, language:, params:, buttons:, url_buttons: [])
      components = [ { type: "body", parameters: params.map { { type: "text", text: it } } } ]
      buttons.each_with_index do |payload, index|
        components << { type: "button", sub_type: "quick_reply", index: index.to_s, parameters: [ { type: "payload", payload: } ] }
      end
      url_buttons.each_with_index do |suffix, index|
        components << { type: "button", sub_type: "url", index: (buttons.size + index).to_s, parameters: [ { type: "text", text: suffix } ] }
      end
      post(to:, type: "template", label: name, template: { name:, language: { code: language }, components: })
    end

    def send_text(to:, body:) = post(to:, type: "text", label: "text", text: { body: })

    private

    def post(to:, type:, label:, **content)
      return sandbox(label) if @settings.sandbox?

      body = { messaging_product: "whatsapp", recipient_type: "individual", to: to.delete_prefix("+"), type:, **content }
      handle(request(body))
    rescue *NETWORK_ERRORS => error
      raise RetryableError, "whatsapp: #{error.class}"
    end

    def request(body)
      uri = URI("https://graph.facebook.com/#{@settings.api_version}/#{@settings.phone_number_id}/messages")
      Net::HTTP.start(uri.host, uri.port, use_ssl: true, open_timeout: OPEN_TIMEOUT, read_timeout: READ_TIMEOUT) do |http|
        post = Net::HTTP::Post.new(uri, "Authorization" => "Bearer #{@settings.access_token}", "Content-Type" => "application/json")
        post.body = body.to_json
        http.request(post)
      end
    end

    def handle(response)
      json = parse(response.body)
      return json.dig("messages", 0, "id") || raise(RetryableError, "whatsapp: respuesta sin id") if response.is_a?(Net::HTTPSuccess)

      code = json.dig("error", "code")
      raise DeliveryFailed, "whatsapp_#{code}" if permanent?(response.code.to_i, code)

      raise RetryableError, "whatsapp: HTTP #{response.code} código #{code.inspect}"
    end

    def permanent?(status, code) = status.between?(400, 499) && ![ 401, 403, 408, 429 ].include?(status) && code && !RETRYABLE_CODES.include?(code)

    def parse(body)
      JSON.parse(body.to_s)
    rescue JSON::ParserError
      {}
    end

    def sandbox(label)
      Rails.logger.info("notifications.whatsapp.sandbox template=#{label}")
      "sandbox-#{SecureRandom.uuid}"
    end
  end
end
