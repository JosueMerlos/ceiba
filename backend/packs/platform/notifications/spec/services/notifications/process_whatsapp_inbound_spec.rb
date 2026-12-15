require "rails_helper"

# Processing of one stored WhatsApp webhook event: it arrives with no tenant and is routed by the message routes.
# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe Notifications::ProcessWhatsappInbound do
  let(:phone) { "+50588001234" }
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:customer) { create_in(organization, :customer, company:, phone_e164: phone, email: "mariela@correo.com") }
  let(:sent_at) { 2.days.ago }

  # A WhatsApp message this company sent to the customer, as WhatsappChannel records it.
  def sent!(org: organization, to: customer, message_id: "wamid.OUT#{SecureRandom.hex(4)}", template: "appointment_reminder", at: sent_at)
    delivery = create_in(org, :delivery, customer: to, channel: "whatsapp", template_key: template, purpose: "appointment_reminders",
                                         provider: "meta", provider_message_id: message_id, sent_at: at, idempotency_key: "appointment:#{SecureRandom.uuid}:reminder:24h")
    Notifications::WhatsappMessageRoute.create!(provider_message_id: message_id, organization_id: org.id, company_id: to.company_id, delivery_id: delivery.id,
                                                recipient_digest: Notifications::RecipientDigest.call(phone), sent_at: at)
    delivery
  end

  def grant!(org: organization, to: customer, channel: "whatsapp")
    with_tenant(org) do
      Notifications::Consent.grant(company: Tenancy::Directory.company!(to.company_id), customer: to.id, purpose: "appointment_reminders", channel:, source: "staff_entry")
    end
  end

  def whatsapp_consent(org: organization, to: customer)
    with_tenant(org) do
      Notifications::Consent.current(company: Tenancy::Directory.company!(to.company_id), customer: to.id, purpose: "appointment_reminders", channel: "whatsapp")
    end
  end

  def process!(kind, key, payload, received_at: Time.current)
    event = Notifications::WhatsappInboundEvent.create!(event_key: key, kind:, payload:, received_at:)
    described_class.call(event.id)
    event.reload
  end

  def status!(delivery, status, at: Time.utc(2026, 12, 9, 21, 1), errors: nil)
    payload = { "id" => delivery.provider_message_id, "status" => status, "timestamp" => at.to_i.to_s, "recipient_id" => "50588001234" }
    payload["errors"] = errors if errors
    process!("status", "#{delivery.provider_message_id}:#{status}", payload)
  end

  def text!(body, context: nil)
    payload = { "from" => "50588001234", "id" => "wamid.IN#{SecureRandom.hex(4)}", "timestamp" => Time.current.to_i.to_s, "type" => "text", "text" => { "body" => body } }
    payload["context"] = { "from" => "15550001111", "id" => context } if context
    process!("message", payload["id"], payload)
  end

  def button!(context:, payload: "confirm_attendance", received_at: Time.current)
    message = { "from" => "50588001234", "id" => "wamid.IN#{SecureRandom.hex(4)}", "timestamp" => Time.current.to_i.to_s, "type" => "button",
                "context" => { "from" => "15550001111", "id" => context }, "button" => { "payload" => payload, "text" => "Confirmo mi asistencia" } }
    process!("message", message["id"], message, received_at:)
  end

  it "procesa un evento una sola vez y borra su contenido", :aggregate_failures do
    delivery = sent!
    event = status!(delivery, "delivered")

    expect(event).to have_attributes(payload: nil, processed_at: be_present)
    expect { described_class.call(event.id) }.not_to(change { with_tenant(organization) { delivery.reload.updated_at } })
  end

  describe "estados de entrega" do
    it "delivered y read anotan cuándo, con la hora de Meta", :aggregate_failures do
      delivery = sent!
      status!(delivery, "delivered", at: Time.utc(2026, 12, 9, 21, 1))
      status!(delivery, "read", at: Time.utc(2026, 12, 9, 21, 7))

      expect(with_tenant(organization) { delivery.reload }).to have_attributes(status: "sent", delivered_at: Time.utc(2026, 12, 9, 21, 1), read_at: Time.utc(2026, 12, 9, 21, 7))
    end

    it "un read que llega antes que el delivered también da la entrega por entregada, y el delivered tardío no la mueve" do
      delivery = sent!
      status!(delivery, "read", at: Time.utc(2026, 12, 9, 21, 7))
      status!(delivery, "delivered", at: Time.utc(2026, 12, 9, 21, 1))

      expect(with_tenant(organization) { delivery.reload.delivered_at }).to eq(Time.utc(2026, 12, 9, 21, 7))
    end

    it "failed pasa la entrega enviada a fallida con el código de Meta" do
      delivery = sent!
      status!(delivery, "failed", errors: [ { "code" => 131_047, "title" => "Re-engagement message" } ])

      expect(with_tenant(organization) { delivery.reload }).to have_attributes(status: "failed", error_code: "whatsapp_131047")
    end

    it "el estado de un mensaje recién recibido sin ruta todavía se reintenta: su envío aún no ha confirmado", :aggregate_failures do
      event = Notifications::WhatsappInboundEvent.create!(event_key: "wamid.EARLY:failed", kind: "status", received_at: Time.current,
                                                          payload: { "id" => "wamid.EARLY", "status" => "failed", "timestamp" => "1765314060" })

      expect { described_class.call(event.id) }.to raise_error(Notifications::ProcessWhatsappInbound::RouteNotYetKnown)
      expect(event.reload).to have_attributes(processed_at: nil, payload: include("id" => "wamid.EARLY"))
    end

    it "un estado «sent» recién recibido no espera a la ruta: no tiene efecto" do
      event = process!("status", "wamid.EARLY:sent", { "id" => "wamid.EARLY", "status" => "sent", "timestamp" => "1765314060" })

      expect(event.processed_at).to be_present
    end

    it "el estado de un mensaje que nadie anotó, pasado el margen, se procesa sin efecto" do
      event = process!("status", "wamid.UNKNOWN:delivered", { "id" => "wamid.UNKNOWN", "status" => "delivered", "timestamp" => "1765314060" },
                       received_at: 11.minutes.ago)

      expect(event.processed_at).to be_present
    end

    it "una ruta que apunta a una entrega de OTRA organización no la toca (se busca dentro del tenant de la ruta)" do
      other = create(:organization)
      foreign = sent!(org: other, to: create_in(other, :customer, company: create_in(other, :company)))
      Notifications::WhatsappMessageRoute.create!(provider_message_id: "wamid.FORGED", organization_id: organization.id, company_id: company.id,
                                                  delivery_id: foreign.id, recipient_digest: Notifications::RecipientDigest.call(phone), sent_at:)

      process!("status", "wamid.FORGED:read", { "id" => "wamid.FORGED", "status" => "read", "timestamp" => "1765314060" })

      expect(with_tenant(other) { foreign.reload.read_at }).to be_nil
    end
  end

  describe "criterio 5: BAJA / STOP" do
    before do
      sent!
      grant!
    end

    [ "BAJA", "baja", "Stop", "STOP ", " Baja.", "bája" ].each do |body|
      it "«#{body}» revoca el WhatsApp con source whatsapp_reply y el id del mensaje como evidencia", :aggregate_failures do
        event = text!(body)

        expect(whatsapp_consent).to be_nil
        revoked = with_tenant(organization) { Notifications::CustomerConsent.where(customer_id: customer.id, channel: "whatsapp").sole }
        expect(revoked).to have_attributes(revoke_source: "whatsapp_reply", revoke_evidence: { "message_id" => event.event_key })
      end
    end

    [ "Bajar la cita", "hola", "No me den de baja", "stop por favor" ].each do |body|
      it "«#{body}» no revoca nada" do
        text!(body)

        expect(whatsapp_consent).to be_present
      end
    end

    it "el siguiente recordatorio ya no sale por WhatsApp: cae al correo" do
      grant!(channel: "email")
      text!("BAJA")
      with_tenant(organization) do
        Notifications.deliver(template: "appointment_reminder", company: Tenancy::Directory.company!(company.id), customer: customer.id, purpose: "appointment_reminders",
                              idempotency_key: "appointment:x:reminder:2h", data: {})
      end

      statuses = with_tenant(organization) { Notifications::Delivery.where(idempotency_key: "appointment:x:reminder:2h").order(:channel).pluck(:channel, :status) }
      expect(statuses).to eq([ %w[email pending], %w[whatsapp skipped_no_consent] ])
    end

    it "sin mensaje citado, revoca en cada empresa que le escribió a ese número en los últimos 60 días", :aggregate_failures do
      other = create(:organization)
      other_customer = create_in(other, :customer, company: create_in(other, :company), phone_e164: phone)
      sent!(org: other, to: other_customer)
      grant!(org: other, to: other_customer)
      old = create(:organization)
      old_customer = create_in(old, :customer, company: create_in(old, :company), phone_e164: phone)
      sent!(org: old, to: old_customer, at: 61.days.ago)
      grant!(org: old, to: old_customer)

      text!("BAJA")

      expect(whatsapp_consent).to be_nil
      expect(whatsapp_consent(org: other, to: other_customer)).to be_nil
      expect(whatsapp_consent(org: old, to: old_customer)).to be_present
    end

    it "citando un mensaje, revoca solo en la empresa que lo envió" do
      other = create(:organization)
      other_customer = create_in(other, :customer, company: create_in(other, :company), phone_e164: phone)
      quoted = sent!(org: other, to: other_customer)
      grant!(org: other, to: other_customer)

      text!("BAJA", context: quoted.provider_message_id)

      expect([ whatsapp_consent.present?, whatsapp_consent(org: other, to: other_customer).present? ]).to eq([ true, false ])
    end

    it "el cliente que ya no tiene ese número conserva su consentimiento (citando o no el mensaje)", :aggregate_failures do
      quoted = sent!
      with_tenant(organization) { customer.update!(phone_e164: "+50577009999") }

      text!("BAJA")
      text!("BAJA", context: quoted.provider_message_id)

      expect(whatsapp_consent).to be_present
    end

    it "un número al que nadie escribió se procesa sin efecto" do
      payload = { "from" => "50599999999", "id" => "wamid.NOBODY", "timestamp" => "1765314060", "type" => "text", "text" => { "body" => "BAJA" } }

      expect(process!("message", "wamid.NOBODY", payload).processed_at).to be_present
    end

    it "un cliente archivado desde entonces no rompe el proceso de los demás" do
      with_tenant(organization) { customer.update!(archived_at: Time.current) }

      expect(text!("BAJA").processed_at).to be_present
    end
  end

  describe "botón «Confirmo mi asistencia»" do
    it "publica la respuesta en el tenant de la entrega citada, con su plantilla y su clave", :aggregate_failures do
      delivery = sent!

      button!(context: delivery.provider_message_id)

      event = with_tenant(organization) { Events::OutboxEvent.where(name: "platform.notification_reply_received.v1").sole }
      expect(event.organization_id).to eq(organization.id)
      expect(event.payload).to eq("delivery_id" => delivery.id, "company_id" => company.id, "customer_id" => customer.id, "template_key" => "appointment_reminder",
                                  "idempotency_key" => delivery.idempotency_key, "reply" => "confirm_attendance")
    end

    it "un botón recién recibido que cita un mensaje aún sin ruta se reintenta" do
      expect { button!(context: "wamid.EARLY") }.to raise_error(Notifications::ProcessWhatsappInbound::RouteNotYetKnown)
    end

    it "un botón de otra respuesta o sin mensaje citado conocido no publica nada" do
      delivery = sent!
      button!(context: delivery.provider_message_id, payload: "otra_cosa")
      button!(context: "wamid.UNKNOWN", received_at: 11.minutes.ago)

      expect(with_tenant(organization) { Events::OutboxEvent.where(name: "platform.notification_reply_received.v1").count }).to eq(0)
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
