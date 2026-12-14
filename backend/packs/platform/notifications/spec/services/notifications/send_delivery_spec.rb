require "rails_helper"

RSpec.describe Notifications::SendDelivery do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company, name: "Estética Rosa") }
  let(:customer) { create_in(organization, :customer, company:, full_name: "Mariela Pérez", email: "mariela@correo.com") }
  let(:data) { { "when_short" => "jueves 10 de diciembre, 10:15 a. m." } }
  let(:guarded) { [] }

  around { |example| with_tenant(organization) { example.run } }

  # The registry is global: the modules' own guards come back after each example.
  around do |example|
    registered = Notifications::SendGuards.registered
    Notifications::SendGuards.reset!
    example.run
  ensure
    Notifications::SendGuards.reset!(registered)
  end

  before { ActionMailer::Base.deliveries.clear }

  def request_confirmation(key = "appointment:1:confirmation")
    Notifications.deliver(template: "appointment_confirmation", company:, customer: customer.id, data:, purpose: "appointment_confirmation",
                          idempotency_key: key, channels: %w[email])
  end

  def drain
    Events::OutboxEvent.where(name: "platform.notification_requested.v1").find_each do |event|
      Events::DeliverJob.new.perform(event.id, "notifications.send")
    end
  end

  def delivery = Notifications::Delivery.find_by!(customer_id: customer.id)

  it "un WhatsApp aceptado queda anotado en las rutas del webhook (en sandbox, con su id simulado)", :aggregate_failures do
    customer.update!(phone_e164: "+50588001234")
    Notifications.deliver(template: "appointment_confirmation", company:, customer: customer.id, purpose: "appointment_confirmation",
                          idempotency_key: "appointment:1:confirmation", channels: %w[whatsapp],
                          data: data.merge("when_long" => "Jueves 10 de diciembre, 10:15 a. m.", "services" => "Corte", "professional_name" => "Rosa", "branch_name" => "Centro"))
    drain

    sent = Notifications::Delivery.find_by!(channel: "whatsapp")
    expect(sent.status).to eq("sent")
    expect(Notifications::WhatsappMessageRoute.find_by!(provider_message_id: sent.provider_message_id)).to have_attributes(delivery_id: sent.id, organization_id: organization.id)
  end

  it "una guarda que dice que el aviso ya no vale deja la entrega skipped_obsolete, sin enviar ni guardar datos", :aggregate_failures do
    Notifications::SendGuards.register("appointment_confirmation", ->(_info) { false })
    request_confirmation
    drain

    expect(delivery).to have_attributes(status: "skipped_obsolete", payload: nil, provider: nil)
    expect(ActionMailer::Base.deliveries).to be_empty
  end

  it "la guarda recibe la entrega sin datos personales y, si permite, se envía", :aggregate_failures do
    seen = guarded
    Notifications::SendGuards.register("appointment_confirmation", ->(info) { seen << info.to_h; true })
    request_confirmation("appointment:7:confirmation")
    drain

    expect(guarded).to eq([ { id: delivery.id, company_id: company.id, customer_id: customer.id, template_key: "appointment_confirmation",
                              idempotency_key: "appointment:7:confirmation" } ])
    expect(delivery.status).to eq("sent")
  end

  it "la guarda de una plantilla no se aplica a otra" do
    Notifications::SendGuards.register("appointment_reminder", ->(_info) { false })
    request_confirmation
    drain

    expect(delivery.status).to eq("sent")
  end

  it "una guarda que lanza no envía: Sidekiq reintenta y la entrega sigue pendiente", :aggregate_failures do
    Notifications::SendGuards.register("appointment_confirmation", ->(_info) { raise "base caída" })
    request_confirmation

    expect { drain }.to raise_error(RuntimeError, "base caída")
    expect(delivery.status).to eq("pending")
    expect(ActionMailer::Base.deliveries).to be_empty
  end

  describe "reintentos agotados" do
    def exhaust(event)
      job = { "class" => "Events::DeliverJob", "args" => [ event.id, "notifications.send" ], "organization_id" => organization.id }
      Events::DeliverJob.sidekiq_retries_exhausted_block.call(job, RuntimeError.new("caído"))
    end

    def request_event = Events::OutboxEvent.find_by!(name: "platform.notification_requested.v1")

    it "una entrega que sigue pendiente queda failed con retries_exhausted y sin datos" do
      request_confirmation
      exhaust(request_event)

      expect(delivery).to have_attributes(status: "failed", error_code: "retries_exhausted", payload: nil)
    end

    it "una entrega ya enviada no cambia" do
      request_confirmation
      drain
      exhaust(request_event)

      expect(delivery).to have_attributes(status: "sent", error_code: nil)
    end
  end
end
