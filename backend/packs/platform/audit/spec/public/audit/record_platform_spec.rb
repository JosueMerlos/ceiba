require "rails_helper"

RSpec.describe Audit, ".record_platform" do
  let(:staff_id) { SecureRandom.uuid }

  def last_row
    ApplicationRecord.connection.select_one("SELECT * FROM platform_audit_events ORDER BY created_at DESC LIMIT 1")
  end

  it "guarda acción y staff, con la IP, el user agent y el request_id de Current" do
    Current.set(ip: "203.0.113.9", user_agent: "Navegador/1", request_id: "req-1") do
      described_class.record_platform(action: "staff.logout", staff_id:)
    end

    expect(last_row).to include("action" => "staff.logout", "staff_id" => staff_id, "user_agent" => "Navegador/1", "request_id" => "req-1")
    expect(last_row["ip"].to_s).to eq("203.0.113.9")
  end

  it "admite un intento sin cuenta, con metadata" do
    described_class.record_platform(action: "staff.login_failed", metadata: { "email_digest" => "abc" })

    expect(last_row).to include("staff_id" => nil, "organization_id" => nil, "grant_id" => nil)
    expect(JSON.parse(last_row["metadata"])).to eq("email_digest" => "abc")
  end

  it "rechaza una acción vacía" do
    expect { described_class.record_platform(action: "") }.to raise_error(ArgumentError)
  end
end
