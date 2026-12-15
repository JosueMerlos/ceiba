require "rails_helper"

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
