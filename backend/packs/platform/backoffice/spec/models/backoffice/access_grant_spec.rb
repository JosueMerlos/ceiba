require "rails_helper"

RSpec.describe Backoffice::AccessGrant do
  let(:organization) { create(:organization) }
  let(:staff) { create(:platform_staff, :enrolled) }
  let(:now) { Time.utc(2026, 1, 15, 12) }

  def build_grant(**attributes)
    described_class.new(staff_id: staff.id, organization_id: organization.id, reason: "El negocio pide revisar su agenda",
                        expires_at: now + 1.hour, **attributes)
  end

  it "es vigente hasta el instante de expires_at, no en él" do
    grant = build_grant.tap(&:save!)

    expect([ grant.current?(now + 1.hour - 1.second), grant.current?(now + 1.hour) ]).to eq([ true, false ])
    expect(described_class.current(now + 1.hour)).to be_empty
  end

  it "un grant revocado no es vigente" do
    grant = build_grant(revoked_at: now).tap(&:save!)

    expect(grant.current?(now)).to be(false)
  end

  [ "a" * 19, "#{' ' * 20}corto#{' ' * 20}" ].each do |reason|
    it "rechaza el motivo #{reason.inspect.truncate(20)} en el modelo y en la base" do
      grant = build_grant(reason:)

      expect(grant).not_to be_valid
      expect { grant.save!(validate: false) }.to raise_error(ActiveRecord::StatementInvalid, /chk_platform_access_grants_reason/)
    end
  end

  it "la base rechaza una sesión canjeada sin token" do
    grant = build_grant.tap(&:save!)
    session = Backoffice::Session.issue_full!(staff:)

    expect do
      Backoffice::SupportSession.create!(grant:, platform_session_id: session.id, code_digest: "x", code_expires_at: now, redeemed_at: now)
    end.to raise_error(ActiveRecord::StatementInvalid, /chk_platform_support_sessions_redeemed/)
  end
end
