require "rails_helper"

RSpec.describe Notifications::WhatsappPurgeJob do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:now) { Time.utc(2026, 12, 14, 9) }

  def route!(sent_at)
    Notifications::WhatsappMessageRoute.create!(provider_message_id: "wamid.#{SecureRandom.hex(4)}", organization_id: organization.id, company_id: SecureRandom.uuid,
                                                delivery_id: SecureRandom.uuid, recipient_digest: "a" * 64, sent_at:)
  end

  def event!(received_at)
    Notifications::WhatsappInboundEvent.create!(event_key: "wamid.#{SecureRandom.hex(4)}", kind: "message", payload: { "x" => 1 }, received_at:)
  end

  it "es un job del sistema que se programa a diario" do
    expect([ described_class.get_sidekiq_options["tenant"], Notifications::Schedule.jobs.fetch("notifications_whatsapp_purge")["class"] ])
      .to eq([ false, described_class.name ])
  end

  it "borra las rutas de más de 60 días y los eventos entrantes de más de 30, y nada más reciente", :aggregate_failures do
    kept_route = route!(now - 59.days)
    route!(now - 61.days)
    kept_event = event!(now - 29.days)
    event!(now - 31.days)

    travel_to(now) { described_class.new.perform }

    expect(Notifications::WhatsappMessageRoute.pluck(:id)).to eq([ kept_route.id ])
    expect(Notifications::WhatsappInboundEvent.pluck(:id)).to eq([ kept_event.id ])
  end
end
