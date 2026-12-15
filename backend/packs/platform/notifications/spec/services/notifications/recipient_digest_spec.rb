require "rails_helper"

RSpec.describe Notifications::RecipientDigest do
  it "el mismo número en E.164 (envío) o en dígitos (webhook de Meta) da la misma huella" do
    expect(described_class.call("+505 8800-1234")).to eq(described_class.call("50588001234"))
  end

  it "números distintos dan huellas distintas" do
    expect(described_class.call("+50588001234")).not_to eq(described_class.call("+50588001235"))
  end

  it "no es el teléfono ni un SHA-256 sin clave (no se revierte con una tabla de números)", :aggregate_failures do
    digest = described_class.call("+50588001234")

    expect(digest).not_to include("88001234")
    expect(digest).not_to eq(Digest::SHA256.hexdigest("50588001234"))
  end

  it "un valor sin dígitos no tiene huella" do
    expect(described_class.call("")).to be_nil
  end
end
