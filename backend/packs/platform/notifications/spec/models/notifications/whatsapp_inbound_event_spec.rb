require "rails_helper"

RSpec.describe Notifications::WhatsappInboundEvent do
  def record!(key, payload: { "text" => { "body" => "BAJA" }, "from" => "50588001234" })
    described_class.transaction(requires_new: true) do
      described_class.create!(event_key: key, kind: "message", payload:, received_at: Time.current)
    end
  end

  it "un mismo evento de Meta se guarda una sola vez" do
    record!("wamid.1")

    expect { record!("wamid.1") }.to raise_error(ActiveRecord::RecordNotUnique)
  end

  it "el contenido (teléfono y texto del cliente) se guarda cifrado", :aggregate_failures do
    event = record!("wamid.2")
    raw = described_class.connection.select_value("SELECT payload FROM whatsapp_inbound_events WHERE id = #{described_class.connection.quote(event.id)}")

    expect(raw).not_to include("50588001234")
    expect(raw).not_to include("BAJA")
    expect(event.reload.payload).to eq({ "text" => { "body" => "BAJA" }, "from" => "50588001234" })
  end

  it "solo admite los tipos message y status" do
    expect { described_class.create!(event_key: "x", kind: "other", payload: {}, received_at: Time.current) }.to raise_error(ActiveRecord::RecordInvalid)
  end
end
