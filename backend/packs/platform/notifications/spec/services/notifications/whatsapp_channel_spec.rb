require "rails_helper"

RSpec.describe Notifications::WhatsappChannel do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company, name: "Estética Rosa") }
  let(:env) { { "WHATSAPP_MODE" => "live", "WHATSAPP_PHONE_NUMBER_ID" => "1234567890", "WHATSAPP_ACCESS_TOKEN" => "t" } }
  let(:settings) { Notifications::WhatsappSettings.from(env, production: false) }
  let(:channel) { described_class.new(client: Notifications::WhatsappClient.new(settings:), settings:) }
  let(:reminder_data) do
    { "day_title" => "Mañana", "when_at" => "jueves 10 de diciembre a las 10:15 a. m.", "branch_name" => "Sucursal Centro",
      "professional_name" => "Rosa Martínez", "customer_first_name" => "Mariela" }
  end

  around { |example| with_tenant(organization) { example.run } }

  it "usa el teléfono del cliente como dirección" do
    contact = Customers::Contact::Data.new(id: "x", company_id: company.id, full_name: "Mariela", phone_e164: "+50588001234", email: nil, archived: false)

    expect(channel.address_for(contact)).to eq("+50588001234")
  end

  describe "#render" do
    it "el recordatorio es la plantilla aprobada con los parámetros en el orden de Meta y el nombre de la empresa", :aggregate_failures do
      message = channel.render(company:, key: "appointment_reminder", data: reminder_data)

      expect(message.name).to eq("ceiba_recordatorio")
      expect(message.params).to eq([ "Mañana", "jueves 10 de diciembre a las 10:15 a. m.", "Estética Rosa", "Sucursal Centro", "Rosa Martínez" ])
      expect(message.buttons).to eq([])
    end

    it "con el botón activado usa la plantilla con «Confirmo mi asistencia»", :aggregate_failures do
      settings = Notifications::WhatsappSettings.from(env.merge("WHATSAPP_REMINDER_CONFIRM_BUTTON" => "true"), production: false)
      message = described_class.new(client: nil, settings:).render(company:, key: "appointment_reminder", data: reminder_data)

      expect(message.name).to eq("ceiba_recordatorio_confirmar")
      expect(message.buttons).to eq([ "confirm_attendance" ])
    end

    it "la confirmación lleva nombre, empresa, cuándo, servicios, profesional y sucursal" do
      data = { "customer_first_name" => "Mariela", "when_long" => "Jueves 10 de diciembre, 10:15 a. m.", "services" => "Corte de dama + Tinte completo",
               "professional_name" => "Rosa Martínez", "branch_name" => "Sucursal Centro" }

      expect(channel.render(company:, key: "appointment_confirmation", data:).params)
        .to eq([ "Mariela", "Estética Rosa", "Jueves 10 de diciembre, 10:15 a. m.", "Corte de dama + Tinte completo", "Rosa Martínez", "Sucursal Centro" ])
    end

    it "un parámetro que falta deja la entrega sin enviar en vez de mandar un hueco" do
      expect { channel.render(company:, key: "appointment_reminder", data: reminder_data.except("branch_name")) }
        .to raise_error(Notifications::TemplateDataMissing)
    end

    it "Meta rechaza saltos de línea y tabulaciones en un parámetro: se aplanan" do
      message = channel.render(company:, key: "appointment_reminder", data: reminder_data.merge("branch_name" => "Sucursal\nCentro\t  Norte"))

      expect(message.params[3]).to eq("Sucursal Centro Norte")
    end

    it "el agradecimiento es un texto libre con el nombre y el día" do
      message = channel.render(company:, key: "appointment_attendance_confirmed", data: { "customer_first_name" => "Mariela", "day_label" => "mañana" })

      expect([ message.name, message.text ]).to eq([ nil, "¡Gracias, Mariela! Su asistencia quedó confirmada. Le esperamos mañana." ])
    end
  end

  describe "#deliver" do
    let(:contact) { Customers::Contact::Data.new(id: "x", company_id: company.id, full_name: "Mariela", phone_e164: "+50588001234", email: nil, archived: false) }

    it "envía la plantilla al teléfono y devuelve el id de Meta" do
      stub_request(:post, "https://graph.facebook.com/v26.0/1234567890/messages")
        .with { |request| JSON.parse(request.body).values_at("to", "type") == [ "50588001234", "template" ] }
        .to_return(status: 200, body: { messages: [ { id: "wamid.1" } ] }.to_json)
      message = channel.render(company:, key: "appointment_reminder", data: reminder_data)

      expect(channel.deliver(delivery: nil, contact:, message:)).to eq("wamid.1")
    end

    it "envía un texto libre cuando el mensaje no es una plantilla" do
      stub_request(:post, "https://graph.facebook.com/v26.0/1234567890/messages")
        .with { |request| JSON.parse(request.body)["type"] == "text" }
        .to_return(status: 200, body: { messages: [ { id: "wamid.2" } ] }.to_json)
      message = channel.render(company:, key: "appointment_attendance_confirmed", data: { "customer_first_name" => "Mariela", "day_label" => "hoy" })

      expect(channel.deliver(delivery: nil, contact:, message:)).to eq("wamid.2")
    end
  end
end
