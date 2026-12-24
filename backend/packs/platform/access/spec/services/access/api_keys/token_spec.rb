require "rails_helper"

RSpec.describe Access::ApiKeys::Token do
  it "genera cb_live_ más 32 alfanuméricos, con su prefijo visible y su huella" do
    generated = described_class.generate

    expect(generated.token).to match(/\Acb_live_[A-Za-z0-9]{32}\z/)
    expect(generated.prefix).to eq(generated.token.first(16))
    expect(generated.digest).to eq(Access::ApiKey.digest(generated.token))
  end

  it "usa cb_test_ cuando API_KEY_ENVIRONMENT es test" do
    expect(described_class.generate(environment: described_class.environment({ "API_KEY_ENVIRONMENT" => "test" })).token).to start_with("cb_test_")
  end

  it "rechaza cualquier otro valor de API_KEY_ENVIRONMENT" do
    expect { described_class.environment({ "API_KEY_ENVIRONMENT" => "prod" }) }.to raise_error(ArgumentError, /API_KEY_ENVIRONMENT/)
  end

  it "no repite tokens" do
    expect(Array.new(20) { described_class.generate.token }.uniq.size).to eq(20)
  end
end
