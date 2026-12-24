require "rails_helper"

# Real committed transactions and threads: what a single connection cannot show.
RSpec.describe Backoffice::RedeemSupportCode do # rubocop:disable RSpec/SpecFilePathFormat
  self.use_transactional_tests = false

  let!(:staff) { create(:platform_staff, :enrolled) }
  let!(:organization) { Tenancy::Organization.create!(name: "Soporte concurrente") }
  let!(:grant) do
    Backoffice::AccessGrant.create!(staff_id: staff.id, organization_id: organization.id, reason: "El negocio pide revisar su agenda",
                                    expires_at: 1.hour.from_now)
  end
  let(:code) { "codigo-de-prueba-#{SecureRandom.hex(16)}" }
  let!(:handoff) do
    Backoffice::SupportSession.create!(grant:, platform_session_id: Backoffice::Session.issue_full!(staff:).id,
                                       code_digest: Backoffice::SupportSession.digest(code), code_expires_at: 1.minute.from_now)
  end

  after do
    OwnerConnection.with do |owner|
      owner.transaction do
        owner.execute("ALTER TABLE platform_audit_events DISABLE TRIGGER USER")
        owner.execute("DELETE FROM platform_audit_events WHERE staff_id = #{owner.quote(staff.id)}")
        owner.execute("ALTER TABLE platform_audit_events ENABLE TRIGGER USER")
      end
    end
    Backoffice::SupportSession.where(grant_id: grant.id).delete_all
    Backoffice::AccessGrant.where(id: grant.id).delete_all
    Backoffice::Session.where(staff_id: staff.id).delete_all
    Backoffice::Staff.where(id: staff.id).delete_all
    Tenancy::Organization.where(id: organization.id).delete_all
  end

  it "dos canjes simultáneos del mismo código abren una sola sesión" do
    barrier = Concurrent::CyclicBarrier.new(2)
    results = Array.new(2) do
      Thread.new do
        ApplicationRecord.connection_pool.with_connection do
          raise "barrier timeout" unless barrier.wait(30)

          described_class.call(code:)
          :opened
        rescue StandardError => error
          error.class
        end
      end
    end.map(&:value)

    expect(results).to contain_exactly(:opened, ActiveRecord::RecordNotFound)
    expect(handoff.reload.redeemed_at).to be_present
  end

  it "una escritura forzada en el contexto de soporte la rechaza PostgreSQL" do
    principal = Access::Principal::StaffSupport.new(id: staff.id, email: staff.email, full_name: staff.full_name,
                                                    organization_id: organization.id, grant_id: grant.id)

    expect do
      Access.with_context(principal:, organization_id: organization.id) do
        ApplicationRecord.connection.execute("UPDATE organizations SET name = 'x' WHERE id = #{ApplicationRecord.connection.quote(organization.id)}")
      end
    end.to raise_error(ActiveRecord::StatementInvalid, /read-only transaction/)
  end
end
