require "rails_helper"

RSpec.describe Notifications::WhatsappClient do
  let(:live_env) do
    { "WHATSAPP_MODE" => "live", "WHATSAPP_PHONE_NUMBER_ID" => "1234567890", "WHATSAPP_ACCESS_TOKEN" => "token-de-prueba" }
  end
  let(:settings) { Notifications::WhatsappSettings.from(live_env, production: false) }
  let(:client) { described_class.new(settings:) }
  let(:endpoint) { "https://graph.facebook.com/v26.0/1234567890/messages" }

  def meta_error(code, status: 400)
    { status:, headers: { "Content-Type" => "application/json" }, body: { error: { code:, message: "detalle de Meta" } }.to_json }
  end

  describe "#send_template" do
    def send_template(**overrides)
      client.send_template(to: "+50588001234", name: "ceiba_recordatorio", language: "es", params: [ "Mañana", "Estética Rosa" ],
                           buttons: [], **overrides)
    end

    it "envía la plantilla con sus parámetros en orden y devuelve el id del mensaje de Meta", :aggregate_failures do
      stub = stub_request(:post, endpoint)
        .with(headers: { "Authorization" => "Bearer token-de-prueba", "Content-Type" => "application/json" },
              body: { messaging_product: "whatsapp", recipient_type: "individual", to: "50588001234", type: "template",
                      template: { name: "ceiba_recordatorio", language: { code: "es" },
                                  components: [ { type: "body", parameters: [ { type: "text", text: "Mañana" }, { type: "text", text: "Estética Rosa" } ] } ] } })
        .to_return(status: 200, headers: { "Content-Type" => "application/json" }, body: { messages: [ { id: "wamid.ABC" } ] }.to_json)

      expect(send_template).to eq("wamid.ABC")
      expect(stub).to have_been_requested.once
    end

    it "añade el botón de respuesta rápida con su payload" do
      stub = stub_request(:post, endpoint)
        .with { |request| JSON.parse(request.body).dig("template", "components").last == { "type" => "button", "sub_type" => "quick_reply", "index" => "0", "parameters" => [ { "type" => "payload", "payload" => "confirm_attendance" } ] } }
        .to_return(status: 200, body: { messages: [ { id: "wamid.BTN" } ] }.to_json)

      send_template(buttons: [ "confirm_attendance" ])

      expect(stub).to have_been_requested.once
    end

    it "un rechazo permanente de Meta (número sin WhatsApp) es DeliveryFailed con su código" do
      stub_request(:post, endpoint).to_return(meta_error(131_026))

      expect { send_template }.to raise_error(Notifications::DeliveryFailed) { expect(it.code).to eq("whatsapp_131026") }
    end

    it "un límite de Meta, un 5xx o un timeout se relanzan para reintentar", :aggregate_failures do
      stub_request(:post, endpoint).to_return(meta_error(130_429)).then.to_return(status: 503, body: "").then.to_timeout

      expect { send_template }.to raise_error(Notifications::WhatsappClient::RetryableError)
      expect { send_template }.to raise_error(Notifications::WhatsappClient::RetryableError)
      expect { send_template }.to raise_error(Notifications::WhatsappClient::RetryableError)
    end

    it "una credencial vencida (401) se reintenta: no es culpa del mensaje" do
      stub_request(:post, endpoint).to_return(meta_error(190, status: 401))

      expect { send_template }.to raise_error(Notifications::WhatsappClient::RetryableError)
    end
  end

  describe "#send_text" do
    it "envía un texto libre" do
      stub = stub_request(:post, endpoint)
        .with(body: { messaging_product: "whatsapp", recipient_type: "individual", to: "50588001234", type: "text", text: { body: "¡Gracias!" } })
        .to_return(status: 200, body: { messages: [ { id: "wamid.TXT" } ] }.to_json)

      expect(client.send_text(to: "+50588001234", body: "¡Gracias!")).to eq("wamid.TXT")
      expect(stub).to have_been_requested.once
    end

    it "fuera de la ventana de 24 h (131047) es un rechazo permanente" do
      stub_request(:post, endpoint).to_return(meta_error(131_047))

      expect { client.send_text(to: "+50588001234", body: "hola") }.to raise_error(Notifications::DeliveryFailed) { expect(it.code).to eq("whatsapp_131047") }
    end
  end

  describe "modo sandbox" do
    let(:settings) { Notifications::WhatsappSettings.from({}, production: false) }

    it "no hace ninguna petición, no escribe el teléfono en el log y devuelve un id sandbox", :aggregate_failures do
      log = StringIO.new
      allow(Rails).to receive(:logger).and_return(ActiveSupport::Logger.new(log))

      id = client.send_template(to: "+50588001234", name: "ceiba_recordatorio", language: "es", params: [ "Mañana" ], buttons: [])

      expect(id).to start_with("sandbox-")
      expect(WebMock).not_to have_requested(:any, /graph.facebook.com/)
      expect(log.string).to include("notifications.whatsapp.sandbox", "ceiba_recordatorio")
      expect(log.string).not_to include("88001234")
      expect(log.string).not_to include("Mañana")
    end
  end
end

RSpec.describe Notifications::WhatsappSettings do
  it "fuera de producción, sin configurar, es sandbox" do
    expect(described_class.from({}, production: false)).to be_sandbox
  end

  it "en producción el modo por defecto es live y falta de token falla nombrando la clave", :aggregate_failures do
    settings = described_class.from({ "WHATSAPP_PHONE_NUMBER_ID" => "1" }, production: true)

    expect(settings).not_to be_sandbox
    expect { settings.access_token }.to raise_error(KeyError, /WHATSAPP_ACCESS_TOKEN/)
  end

  it "el botón «Confirmo mi asistencia» está apagado salvo que se active", :aggregate_failures do
    expect(described_class.from({}, production: false).confirm_button?).to be(false)
    expect(described_class.from({ "WHATSAPP_REMINDER_CONFIRM_BUTTON" => "true" }, production: false).confirm_button?).to be(true)
  end

  it "un modo desconocido falla en vez de enviar a ciegas" do
    expect { described_class.from({ "WHATSAPP_MODE" => "prod" }, production: false) }.to raise_error(ArgumentError, /WHATSAPP_MODE/)
  end
end
