require "rails_helper"

# The WhatsApp (Meta) webhook: anonymous, outside /api/v1. A POST is accepted only with the HMAC of its exact body; it is
# stored (content encrypted) and processed later, once per event.
RSpec.describe "Webhook de WhatsApp" do
  let(:settings) { Notifications::WhatsappSettings.current }
  let(:message) do
    { "from" => "50588001234", "id" => "wamid.IN1", "timestamp" => "1765738800", "type" => "text", "text" => { "body" => "BAJA" } }
  end
  let(:status) { { "id" => "wamid.OUT1", "status" => "delivered", "timestamp" => "1765738801", "recipient_id" => "50588001234" } }
  let(:body) do
    { "object" => "whatsapp_business_account",
      "entry" => [ { "id" => "waba", "changes" => [ { "field" => "messages", "value" => {
        "messaging_product" => "whatsapp", "metadata" => { "phone_number_id" => "1" },
        "contacts" => [ { "profile" => { "name" => "Mariela" }, "wa_id" => "50588001234" } ],
        "messages" => [ message ], "statuses" => [ status ]
      } } ] } ] }.to_json
  end

  def signature(payload, secret: settings.app_secret) = "sha256=#{OpenSSL::HMAC.hexdigest('SHA256', secret, payload)}"

  def deliver(payload = body, signature: signature(payload))
    headers = { "CONTENT_TYPE" => "application/json" }
    headers["X-Hub-Signature-256"] = signature if signature
    post "/api/webhooks/whatsapp", params: payload, headers:
  end

  def events = Notifications::WhatsappInboundEvent.order(:event_key)

  describe "criterio 4: firma" do
    it "con la firma correcta responde 200, guarda cada mensaje y cada estado y encola su proceso", :aggregate_failures do
      deliver

      expect(response).to have_http_status(:ok)
      expect(events.pluck(:event_key, :kind)).to eq([ %w[wamid.IN1 message], %w[wamid.OUT1:delivered status] ])
      expect(events.first.payload).to eq(message)
      expect(Notifications::WhatsappInboundJob.jobs.map { it["args"] }).to match_array(events.map { [ it.id ] })
    end

    {
      "sin firma" => nil,
      "con una firma de otro secreto" => :other_secret,
      "con la firma de otro cuerpo" => :other_body,
      "con una firma mal formada" => "sha256=zz"
    }.each do |label, forged|
      it "#{label} responde 401 problem+json y no guarda nada", :aggregate_failures do
        value = case forged
        when :other_secret then signature(body, secret: "otro-secreto")
        when :other_body then signature(body.sub("BAJA", "HOLA"))
        else forged
        end
        allow(Rails.logger).to receive(:warn)

        deliver(body, signature: value)

        expect(response).to have_http_status(:unauthorized)
        expect(response.media_type).to eq("application/problem+json")
        expect(response.parsed_body).to include("code" => "notifications.webhook_signature_invalid")
        expect(events.count).to eq(0)
        expect(Notifications::WhatsappInboundJob.jobs).to be_empty
        expect(Rails.logger).to have_received(:warn).with(satisfy { |line| line.to_s.include?("whatsapp.webhook.signature_invalid") && !line.to_s.include?("50588001234") })
      end
    end

    it "el mismo evento entregado dos veces, ya procesado, se guarda y se procesa una sola vez", :aggregate_failures do
      deliver
      # Past the route grace period: the status of an unknown message is then processed without effect.
      events.update_all(received_at: 11.minutes.ago)
      Notifications::WhatsappInboundJob.drain
      deliver

      expect(response).to have_http_status(:ok)
      expect(events.count).to eq(2)
      expect(Notifications::WhatsappInboundJob.jobs).to be_empty
    end

    it "un evento repetido que sigue sin procesar (su encolado falló) se vuelve a encolar" do
      deliver
      Notifications::WhatsappInboundJob.clear
      deliver

      expect(Notifications::WhatsappInboundJob.jobs.map { it["args"] }).to match_array(events.map { [ it.id ] })
    end

    it "los estados sucesivos de un mismo mensaje (entregado, leído) son eventos distintos" do
      deliver
      read = body.sub('"status":"delivered"', '"status":"read"')
      deliver(read)

      expect(events.pluck(:event_key)).to include("wamid.OUT1:delivered", "wamid.OUT1:read")
    end

    it "un cuerpo firmado sin mensajes ni estados responde 200 y no guarda nada" do
      deliver({ "object" => "whatsapp_business_account", "entry" => [] }.to_json)

      expect([ response.status, events.count ]).to eq([ 200, 0 ])
    end

    it "un cuerpo firmado que no es JSON responde 400" do
      deliver("no es json")

      expect(response).to have_http_status(:bad_request)
    end
  end

  describe "verificación de Meta (GET)" do
    it "con el token correcto devuelve el desafío tal cual" do
      get "/api/webhooks/whatsapp", params: { "hub.mode" => "subscribe", "hub.verify_token" => settings.verify_token, "hub.challenge" => "1158201444" }

      expect([ response.status, response.body ]).to eq([ 200, "1158201444" ])
    end

    it "con otro token responde 403 y no devuelve el desafío", :aggregate_failures do
      get "/api/webhooks/whatsapp", params: { "hub.mode" => "subscribe", "hub.verify_token" => "otro", "hub.challenge" => "1158201444" }

      expect(response).to have_http_status(:forbidden)
      expect(response.body).not_to include("1158201444")
    end
  end

  it "el teléfono, el nombre y el texto del cliente no llegan a los logs (filtro de parámetros)" do
    filtered = ActiveSupport::ParameterFilter.new(Rails.application.config.filter_parameters).filter(JSON.parse(body)).to_json

    expect(filtered).not_to include("50588001234", "Mariela", "BAJA")
  end
end
