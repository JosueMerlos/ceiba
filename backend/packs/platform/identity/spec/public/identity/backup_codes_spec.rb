require "rails_helper"

RSpec.describe Identity::BackupCodes do
  it "genera 8 códigos distintos de 10 caracteres sin ambiguos" do
    codes = described_class.generate

    expect(codes.uniq.size).to eq(8)
    expect(codes).to all(match(/\A[2-9A-HJ-NP-Z]{10}\z/))
  end

  it "los presenta en dos grupos de cinco" do
    expect(described_class.format("ABCDE23456")).to eq("ABCDE-23456")
  end

  it "da el mismo digest con guion, espacios o minúsculas" do
    digest = described_class.digest("ABCDE23456")

    [ "ABCDE-23456", "abcde 23456", " abcde-23456 " ].each do |typed|
      expect(described_class.digest(typed)).to eq(digest)
    end
  end

  it "no guarda el código dentro del digest y distingue códigos distintos" do
    expect(described_class.digest("ABCDE23456")).not_to include("ABCDE23456")
    expect(described_class.digest("ABCDE23456")).not_to eq(described_class.digest("ABCDE23457"))
  end
end
