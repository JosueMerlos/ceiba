require "rails_helper"

RSpec.describe Notifications, ".deliver" do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company, name: "Estética Rosa") }
  let(:customer) { create_in(organization, :customer, company:, full_name: "Mariela Pérez", email: "mariela@correo.com") }
  let(:data) { { "when_short" => "jueves 10 de diciembre, 10:15 a. m.", "day_label" => "mañana" } }

  around { |example| with_tenant(organization) { example.run } }
  before { ActionMailer::Base.deliveries.clear }

  def deliver(purpose: "appointment_confirmation", template: "appointment_confirmation", key: "appointment:1:confirmation", **overrides)
    described_class.deliver(template:, company:, customer: customer.id, data:, purpose:, idempotency_key: key, **overrides)
  end

  def deliveries = Notifications::Delivery.where(customer_id: customer.id)
  def requests = Events::OutboxEvent.where(name: "platform.notification_requested.v1").order(:id)

  # Runs the send subscriber for every pending request, as the relay would after the commit.
  def drain
    requests.each { |event| Events::DeliverJob.new.perform(event.id, "notifications.send") }
  end

  def grant_reminders(channel)
    Notifications::Consent.grant(company:, customer: customer.id, purpose: "appointment_reminders", channel:, source: "staff_entry")
  end

  it "sin consentimiento para recordatorios no envía nada y la entrega queda skipped_no_consent", :aggregate_failures do
    results = deliver(purpose: "appointment_reminders", template: "appointment_reminder", key: "appointment:1:reminder:24h")
    drain

    expect(results.map(&:to_h)).to eq([ { id: deliveries.sole.id, channel: "email", status: "skipped_no_consent" } ])
    expect(deliveries.sole).to have_attributes(purpose: "appointment_reminders", payload: nil)
    expect(requests).to be_empty
    expect(ActionMailer::Base.deliveries).to be_empty
  end

  it "sin ningún consentimiento, la confirmación se envía y queda registrada con su finalidad", :aggregate_failures do
    deliver
    expect(deliveries.sole.status).to eq("pending")

    drain

    expect(ActionMailer::Base.deliveries.map(&:to)).to eq([ [ "mariela@correo.com" ] ])
    expect(deliveries.sole).to have_attributes(status: "sent", purpose: "appointment_confirmation", provider: "smtp", payload: nil)
    expect(deliveries.sole.provider_message_id).to eq(ActionMailer::Base.deliveries.sole.message_id)
  end

  it "dos llamadas con la misma clave dejan una sola entrega y un solo correo", :aggregate_failures do
    first = deliver
    second = deliver
    drain

    expect(second.map(&:id)).to eq(first.map(&:id))
    expect([ deliveries.count, requests.count, ActionMailer::Base.deliveries.size ]).to eq([ 1, 1, 1 ])
  end

  it "el consentimiento es por canal: aceptar WhatsApp no habilita el correo" do
    grant_reminders("whatsapp")

    expect(deliver(purpose: "appointment_reminders", template: "appointment_reminder").map(&:status)).to eq([ "skipped_no_consent" ])
  end

  it "con consentimiento de correo, el recordatorio se envía" do
    grant_reminders("email")
    deliver(purpose: "appointment_reminders", template: "appointment_reminder")
    drain

    expect(deliveries.sole.status).to eq("sent")
  end

  it "un cliente sin correo queda skipped_no_address, sin datos guardados" do
    customer.update!(email: nil)

    expect(deliver.map(&:status)).to eq([ "skipped_no_address" ])
    expect(deliveries.sole.payload).to be_nil
  end

  it "guarda los datos cifrados mientras la entrega espera y los borra al enviarla", :aggregate_failures do
    deliver
    raw = ApplicationRecord.connection.select_value("SELECT payload FROM deliveries WHERE id = #{ApplicationRecord.connection.quote(deliveries.sole.id)}")
    expect(raw).not_to include("jueves")
    expect(deliveries.sole.payload).to include("jueves")

    drain

    expect(deliveries.sole.reload.payload).to be_nil
  end

  it "si el consentimiento se revoca entre la petición y el envío, no envía", :aggregate_failures do
    grant_reminders("email")
    deliver(purpose: "appointment_reminders", template: "appointment_reminder")
    Notifications::Consent.revoke(company:, customer: customer.id, purpose: "appointment_reminders", channel: "email", source: "whatsapp_reply")

    drain

    expect(deliveries.sole).to have_attributes(status: "skipped_no_consent", payload: nil)
    expect(ActionMailer::Base.deliveries).to be_empty
  end

  it "una plantilla sin los datos que pide deja la entrega en failed, sin correo", :aggregate_failures do
    described_class.deliver(template: "appointment_confirmation", company:, customer: customer.id, data: {}, purpose: "appointment_confirmation",
                            idempotency_key: "appointment:2:confirmation")
    drain

    expect(deliveries.sole).to have_attributes(status: "failed", error_code: "template_data_missing", payload: nil)
    expect(ActionMailer::Base.deliveries).to be_empty
  end

  it "fuera de una transacción falla" do
    allow(ApplicationRecord.connection).to receive(:transaction_open?).and_return(false)

    expect { deliver }.to raise_error(Notifications::NotInTransaction)
  end

  it "rechaza un cliente de otra empresa de la misma organización" do
    other = create(:customer, company: create(:company))

    expect { deliver(customer: other.id) }.to raise_error(Notifications::UnknownCustomer)
  end

  it "rechaza una finalidad o una plantilla desconocidas", :aggregate_failures do
    expect { deliver(purpose: "marketing") }.to raise_error(ArgumentError)
    expect { deliver(template: "no_existe") }.to raise_error(Notifications::UnknownTemplate)
  end

  it "la misma clave con otro cliente o finalidad falla en vez de devolver la entrega ajena", :aggregate_failures do
    deliver
    other = create(:customer, company:, email: "otro@correo.com")

    expect { deliver(customer: other.id) }.to raise_error(Notifications::IdempotencyKeyReused)
    expect { deliver(purpose: "appointment_reminders", template: "appointment_reminder") }.to raise_error(Notifications::IdempotencyKeyReused)
  end

  it "la misma clave en otra empresa de la organización es otra entrega" do
    deliver
    sibling = create(:company)
    other = create(:customer, company: sibling, email: "otro@correo.com")

    expect { described_class.deliver(template: "appointment_confirmation", company: sibling, customer: other.id, data:, purpose: "appointment_confirmation", idempotency_key: "appointment:1:confirmation") }
      .to change(Notifications::Delivery, :count).by(1)
  end

  it "el suscriptor entregado dos veces no reenvía" do
    deliver
    event = requests.sole
    2.times { Events::DeliverJob.new.perform(event.id, "notifications.send") }

    expect(ActionMailer::Base.deliveries.size).to eq(1)
  end

  it "el suscriptor sin delivery_id o con uno inexistente no hace nada" do
    handler = Events::Subscriptions.find("platform.notification_requested.v1", "notifications.send").handler
    event = Struct.new(:payload).new({ "delivery_id" => SecureRandom.uuid })

    expect { handler.call(event) }.not_to raise_error
  end
end
