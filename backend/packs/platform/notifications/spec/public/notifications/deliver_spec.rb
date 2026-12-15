require "rails_helper"

RSpec.describe Notifications, ".deliver" do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company, name: "Estética Rosa") }
  let(:customer) { create_in(organization, :customer, company:, full_name: "Mariela Pérez", email: "mariela@correo.com") }
  let(:data) do
    { "when_short" => "jueves 10 de diciembre, 10:15 a. m.", "day_label" => "mañana", "day_title" => "Mañana",
      "when_long" => "Jueves 10 de diciembre, 10:15 a. m.", "when_at" => "jueves 10 de diciembre a las 10:15 a. m.",
      "services" => "Corte de dama", "professional_name" => "Rosa Martínez", "branch_name" => "Sucursal Centro" }
  end

  around { |example| with_tenant(organization) { example.run } }
  before { ActionMailer::Base.deliveries.clear }

  def deliver(purpose: "appointment_confirmation", template: "appointment_confirmation", key: "appointment:1:confirmation", **overrides)
    described_class.deliver(template:, company:, customer: customer.id, data:, purpose:, idempotency_key: key, **overrides)
  end

  def deliveries = Notifications::Delivery.where(customer_id: customer.id)
  def on(channel) = deliveries.find_by!(channel:)
  def statuses = deliveries.order(:channel).pluck(:channel, :status)
  def requests = Events::OutboxEvent.where(name: "platform.notification_requested.v1").order(:id)

  # Runs the send subscriber for every pending request, as the relay would after the commit.
  def drain
    requests.each { |event| Events::DeliverJob.new.perform(event.id, "notifications.send") }
  end

  def grant_reminders(channel)
    Notifications::Consent.grant(company:, customer: customer.id, purpose: "appointment_reminders", channel:, source: "staff_entry")
  end

  it "sin consentimiento para recordatorios no envía nada y cada canal queda skipped_no_consent", :aggregate_failures do
    results = deliver(purpose: "appointment_reminders", template: "appointment_reminder", key: "appointment:1:reminder:24h")
    drain

    expect(results.map(&:to_h)).to eq([ { id: on("whatsapp").id, channel: "whatsapp", status: "skipped_no_consent" },
                                        { id: on("email").id, channel: "email", status: "skipped_no_consent" } ])
    expect(deliveries.pluck(:purpose, :payload).uniq).to eq([ [ "appointment_reminders", nil ] ])
    expect(requests).to be_empty
    expect(ActionMailer::Base.deliveries).to be_empty
  end

  it "sin ningún consentimiento, la confirmación sale por WhatsApp y por correo y queda registrada con su finalidad", :aggregate_failures do
    deliver
    expect(statuses).to eq([ %w[email pending], %w[whatsapp pending] ])

    drain

    expect(ActionMailer::Base.deliveries.map(&:to)).to eq([ [ "mariela@correo.com" ] ])
    expect(on("email")).to have_attributes(status: "sent", purpose: "appointment_confirmation", provider: "smtp", payload: nil)
    expect(on("email").provider_message_id).to eq(ActionMailer::Base.deliveries.sole.message_id)
    expect(on("whatsapp")).to have_attributes(status: "sent", purpose: "appointment_confirmation", provider: "meta", payload: nil)
    expect(on("whatsapp").provider_message_id).to start_with("sandbox-")
  end

  it "channels: limita la confirmación a los canales pedidos" do
    deliver(channels: %w[whatsapp])

    expect(statuses).to eq([ %w[whatsapp pending] ])
  end

  it "con consentimiento de WhatsApp y de correo, el recordatorio sale SOLO por WhatsApp", :aggregate_failures do
    grant_reminders("whatsapp")
    grant_reminders("email")
    results = deliver(purpose: "appointment_reminders", template: "appointment_reminder")

    expect(results.map(&:channel)).to eq(%w[whatsapp])
    expect(statuses).to eq([ %w[whatsapp pending] ])
  end

  it "sin consentimiento de WhatsApp pero con el de correo, el recordatorio sale por correo" do
    grant_reminders("email")
    deliver(purpose: "appointment_reminders", template: "appointment_reminder")

    expect(statuses).to eq([ %w[email pending], %w[whatsapp skipped_no_consent] ])
  end

  it "repetir la clave tras cambiar el consentimiento devuelve las mismas entregas y no abre otro canal", :aggregate_failures do
    grant_reminders("whatsapp")
    grant_reminders("email")
    first = deliver(purpose: "appointment_reminders", template: "appointment_reminder")
    Notifications::Consent.revoke(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp", source: "whatsapp_reply")

    second = deliver(purpose: "appointment_reminders", template: "appointment_reminder")

    expect(second.map(&:id)).to eq(first.map(&:id))
    expect(statuses).to eq([ %w[whatsapp pending] ])
  end

  it "una finalidad que no es la de la plantilla falla sin crear nada", :aggregate_failures do
    expect { deliver(purpose: "appointment_confirmation", template: "appointment_reminder") }.to raise_error(ArgumentError, /appointment_reminders/)
    expect { deliver(purpose: "appointment_reminders", template: "appointment_confirmation") }.to raise_error(ArgumentError)
    expect(deliveries).to be_empty
  end

  it "dos llamadas con la misma clave dejan una sola entrega y un solo correo", :aggregate_failures do
    first = deliver
    second = deliver
    drain

    expect(second.map(&:id)).to eq(first.map(&:id))
    expect([ deliveries.count, requests.count, ActionMailer::Base.deliveries.size ]).to eq([ 2, 2, 1 ])
  end

  it "el consentimiento es por canal: aceptar el correo no habilita WhatsApp" do
    grant_reminders("email")

    expect(deliver(purpose: "appointment_reminders", template: "appointment_reminder").map { [ it.channel, it.status ] })
      .to eq([ %w[whatsapp skipped_no_consent], %w[email pending] ])
  end

  it "con consentimiento de correo, el recordatorio se envía" do
    grant_reminders("email")
    deliver(purpose: "appointment_reminders", template: "appointment_reminder")
    drain

    expect(on("email").status).to eq("sent")
  end

  it "un cliente sin correo queda skipped_no_address, sin datos guardados" do
    customer.update!(email: nil)

    expect(deliver.map(&:status)).to eq(%w[pending skipped_no_address])
    expect(on("email").payload).to be_nil
  end

  it "guarda los datos cifrados mientras la entrega espera y los borra al enviarla", :aggregate_failures do
    deliver
    raw = ApplicationRecord.connection.select_value("SELECT payload FROM deliveries WHERE id = #{ApplicationRecord.connection.quote(on("email").id)}")
    expect(raw).not_to include("jueves")
    expect(on("email").payload).to include("jueves")

    drain

    expect(deliveries.pluck(:payload)).to eq([ nil, nil ])
  end

  it "si el consentimiento se revoca entre la petición y el envío, no envía", :aggregate_failures do
    grant_reminders("email")
    deliver(purpose: "appointment_reminders", template: "appointment_reminder")
    Notifications::Consent.revoke(company:, customer: customer.id, purpose: "appointment_reminders", channel: "email", source: "whatsapp_reply")

    drain

    expect(on("email")).to have_attributes(status: "skipped_no_consent", payload: nil)
    expect(ActionMailer::Base.deliveries).to be_empty
  end

  it "una plantilla sin los datos que pide deja la entrega en failed, sin correo", :aggregate_failures do
    described_class.deliver(template: "appointment_confirmation", company:, customer: customer.id, data: {}, purpose: "appointment_confirmation",
                            idempotency_key: "appointment:2:confirmation")
    drain

    expect(deliveries.pluck(:status, :error_code, :payload).uniq).to eq([ [ "failed", "template_data_missing", nil ] ])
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
      .to change(Notifications::Delivery, :count).by(2)
  end

  it "el suscriptor entregado dos veces no reenvía" do
    deliver(channels: %w[email])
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
