require "rails_helper"

RSpec.describe Api::BackofficeHost do
  def request_for(host, extra = {})
    ActionDispatch::TestRequest.create({ "HTTP_HOST" => host }.merge(extra))
  end

  it "acepta el host del back-office y rechaza el del panel" do
    expect(described_class.matches?(request_for("admin.example.com"))).to be(true)
    expect(described_class.matches?(request_for("www.example.com"))).to be(false)
  end

  it "ignora las mayúsculas y el puerto del Host" do
    expect(described_class.matches?(request_for("ADMIN.Example.com:8080"))).to be(true)
  end

  it "rechaza hosts que solo se parecen" do
    expect(described_class.matches?(request_for("admin.example.com.evil.test"))).to be(false)
    expect(described_class.matches?(request_for("xadmin.example.com"))).to be(false)
  end

  it "no se deja engañar por un X-Forwarded-Host falsificado" do
    forged = request_for("www.example.com", "HTTP_X_FORWARDED_HOST" => "admin.example.com")

    expect(described_class.matches?(forged)).to be(false)
  end

  context "sin origen de back-office configurado" do
    before { allow(Rails.configuration.x.backoffice).to receive(:origin).and_return(nil) }

    it "ningún host vale" do
      expect(described_class.matches?(request_for("admin.example.com"))).to be(false)
      expect(described_class.matches?(request_for(""))).to be(false)
    end
  end
end
