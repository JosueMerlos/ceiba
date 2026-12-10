require "rails_helper"

# Archiving a customer withdraws their consents: the phone may later be restored for someone else, who must not inherit
# them. Driven through Customers::Archive, the only way a customer is archived.
RSpec.describe Notifications::ArchiveHook do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:customer) { create_in(organization, :customer, company:, email: "ana@ejemplo.com") }
  let(:actor_id) { SecureRandom.uuid_v7 }

  around { |example| with_tenant(organization) { example.run } }

  before { Current.principal = Data.define(:id) { def actor_type = "user" }.new(id: actor_id) }

  def grant(channel)
    Notifications::Consent.grant(company:, customer: customer.id, purpose: "appointment_reminders", channel:, source: "staff_entry")
  end

  def archive = Customers::Archive.call(customer: Customers::Customer.find(customer.id))
  def rows = Notifications::CustomerConsent.where(customer_id: customer.id).order(:channel)

  it "al archivar retira cada consentimiento vigente con fuente `archive` y quién archivó", :aggregate_failures do
    grant("email")
    grant("whatsapp")
    archived_at = 1.hour.from_now.change(usec: 0)

    travel_to(archived_at) { archive }

    expect(rows.pluck(:channel, :revoked_at, :revoke_source))
      .to eq([ [ "email", archived_at, "archive" ], [ "whatsapp", archived_at, "archive" ] ])
    expect(rows.pluck(:revoke_evidence).uniq).to eq([ { "actor_id" => actor_id } ])
    expect(Events::OutboxEvent.where(name: "platform.customer_consent_changed.v1").last(2).map { it.payload.slice("change", "source") })
      .to eq([ { "change" => "revoked", "source" => "archive" } ] * 2)
  end

  it "un consentimiento ya retirado conserva su retirada original" do
    grant("whatsapp")
    Notifications::Consent.revoke(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry")

    expect { archive }.not_to(change { rows.pluck(:revoked_at, :revoke_source) })
  end

  it "archivar a quien ya está archivado no toca nada" do
    grant("whatsapp")
    archive
    Notifications::CustomerConsent.where(customer_id: customer.id).update_all(revoke_source: "staff_entry")

    expect { archive }.not_to(change { rows.pluck(:revoked_at, :revoke_source) })
  end

  it "si un retiro falla, el cliente tampoco queda archivado" do
    grant("whatsapp")
    allow(Notifications::Consent).to receive(:revoke).and_raise(ActiveRecord::StatementInvalid, "boom")

    record = Customers::Customer.find(customer.id)

    expect { Customers::Archive.call(customer: record) }.to raise_error(ActiveRecord::StatementInvalid)
    expect([ Customers::Customer.find(customer.id).archived_at, record.archived? ]).to eq([ nil, false ])
  end
end
