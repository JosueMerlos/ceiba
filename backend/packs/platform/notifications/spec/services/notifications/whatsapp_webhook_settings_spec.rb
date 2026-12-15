require "rails_helper"

RSpec.describe Notifications::WhatsappSettings, "#app_secret y #verify_token" do # rubocop:disable RSpec/SpecFilePathFormat
  it "fuera de producción usa valores de desarrollo si no están configurados", :aggregate_failures do
    settings = described_class.from({}, production: false)

    expect(settings.app_secret).to be_present
    expect(settings.verify_token).to be_present
  end

  it "en producción, sin configurar, falla nombrando la variable", :aggregate_failures do
    settings = described_class.from({}, production: true)

    expect { settings.app_secret }.to raise_error(KeyError, /WHATSAPP_APP_SECRET/)
    expect { settings.verify_token }.to raise_error(KeyError, /WHATSAPP_VERIFY_TOKEN/)
  end

  it "usa los valores configurados" do
    settings = described_class.from({ "WHATSAPP_APP_SECRET" => "s", "WHATSAPP_VERIFY_TOKEN" => "v" }, production: true)

    expect([ settings.app_secret, settings.verify_token ]).to eq(%w[s v])
  end
end
