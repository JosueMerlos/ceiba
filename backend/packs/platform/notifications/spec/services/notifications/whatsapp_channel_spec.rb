require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers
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

    describe "el botón con el enlace a Mi cita" do
      let(:path) { "c/estetica-rosa/manage/abcDEF123_-abcDEF123_-abcDEF123_-abcDEF123" }
      let(:linked_data) { reminder_data.merge("manage_path" => path) }

      def render_with(flags, key: "appointment_reminder", data: linked_data)
        settings = Notifications::WhatsappSettings.from(env.merge(flags), production: false)
        described_class.new(client: nil, settings:).render(company:, key:, data:)
      end

      it "sin la bandera las plantillas aprobadas no cambian aunque haya enlace", :aggregate_failures do
        message = render_with({})

        expect(message).to eq(channel.render(company:, key: "appointment_reminder", data: reminder_data))
        expect(message.url_buttons).to eq([])
      end

      it "con la bandera usa la plantilla _enlace con el sufijo de la URL como parámetro del botón", :aggregate_failures do
        message = render_with({ "WHATSAPP_MANAGE_LINK_BUTTON" => "true" })

        expect([ message.name, message.buttons, message.url_buttons ]).to eq([ "ceiba_recordatorio_enlace", [], [ path ] ])
        expect(message.params).to eq(channel.render(company:, key: "appointment_reminder", data: reminder_data).params)
      end

      it "con las dos banderas, la de confirmar asistencia con enlace: respuesta rápida y URL" do
        message = render_with({ "WHATSAPP_MANAGE_LINK_BUTTON" => "true", "WHATSAPP_REMINDER_CONFIRM_BUTTON" => "true" })

        expect([ message.name, message.buttons, message.url_buttons ]).to eq([ "ceiba_recordatorio_confirmar_enlace", [ "confirm_attendance" ], [ path ] ])
      end

      it "la confirmación de la reserva con la bandera es ceiba_cita_reservada_enlace" do
        data = { "customer_first_name" => "Mariela", "when_long" => "Jueves", "services" => "Corte", "professional_name" => "Rosa",
                 "branch_name" => "Centro", "manage_path" => path }

        expect(render_with({ "WHATSAPP_MANAGE_LINK_BUTTON" => "true" }, key: "appointment_confirmation", data:).name).to eq("ceiba_cita_reservada_enlace")
      end

      it "con la bandera pero sin enlace en los datos usa la plantilla de siempre" do
        expect(render_with({ "WHATSAPP_MANAGE_LINK_BUTTON" => "true" }, data: reminder_data).name).to eq("ceiba_recordatorio")
      end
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
    let(:customer) { create_in(organization, :customer, company:, phone_e164: "+50588001234") }
    let(:contact) { Customers::Contact::Data.new(id: customer.id, company_id: company.id, full_name: "Mariela", phone_e164: "+50588001234", email: nil, archived: false) }
    let(:delivery) { create(:delivery, customer:, channel: "whatsapp", template_key: "appointment_reminder", purpose: "appointment_reminders", status: "pending") }

    it "envía la plantilla al teléfono y devuelve el id de Meta" do
      stub_request(:post, "https://graph.facebook.com/v26.0/1234567890/messages")
        .with { |request| JSON.parse(request.body).values_at("to", "type") == [ "50588001234", "template" ] }
        .to_return(status: 200, body: { messages: [ { id: "wamid.1" } ] }.to_json)
      message = channel.render(company:, key: "appointment_reminder", data: reminder_data)

      expect(channel.deliver(delivery:, contact:, message:)).to eq("wamid.1")
    end

    it "envía el botón URL de la plantilla con enlace" do
      stub = stub_request(:post, "https://graph.facebook.com/v26.0/1234567890/messages")
             .with { |request| JSON.parse(request.body).dig("template", "components").last["sub_type"] == "url" }
             .to_return(status: 200, body: { messages: [ { id: "wamid.4" } ] }.to_json)
      linked = Notifications::WhatsappSettings.from(env.merge("WHATSAPP_MANAGE_LINK_BUTTON" => "true"), production: false)
      linked_channel = described_class.new(client: Notifications::WhatsappClient.new(settings: linked), settings: linked)
      message = linked_channel.render(company:, key: "appointment_reminder", data: reminder_data.merge("manage_path" => "c/rosa/manage/x"))

      linked_channel.deliver(delivery:, contact:, message:)

      expect(stub).to have_been_requested.once
    end

    it "envía un texto libre cuando el mensaje no es una plantilla" do
      stub_request(:post, "https://graph.facebook.com/v26.0/1234567890/messages")
        .with { |request| JSON.parse(request.body)["type"] == "text" }
        .to_return(status: 200, body: { messages: [ { id: "wamid.2" } ] }.to_json)
      message = channel.render(company:, key: "appointment_attendance_confirmed", data: { "customer_first_name" => "Mariela", "day_label" => "hoy" })

      expect(channel.deliver(delivery:, contact:, message:)).to eq("wamid.2")
    end

    it "anota a qué organización, empresa y entrega pertenece el mensaje, con el teléfono solo como huella", :aggregate_failures do
      stub_request(:post, "https://graph.facebook.com/v26.0/1234567890/messages").to_return(status: 200, body: { messages: [ { id: "wamid.3" } ] }.to_json)
      message = channel.render(company:, key: "appointment_reminder", data: reminder_data)

      channel.after_sent(delivery:, contact:, message_id: channel.deliver(delivery:, contact:, message:))

      route = Notifications::WhatsappMessageRoute.find_by!(provider_message_id: "wamid.3")
      expect(route).to have_attributes(organization_id: organization.id, company_id: company.id, delivery_id: delivery.id,
                                       recipient_digest: Notifications::RecipientDigest.call("50588001234"))
      expect(route.attributes.values.join).not_to include("88001234")
    end

    it "un rechazo de Meta no llega a anotar nada (el envío lanza antes)" do
      stub_request(:post, "https://graph.facebook.com/v26.0/1234567890/messages")
        .to_return(status: 400, body: { error: { code: 131_026, message: "undeliverable" } }.to_json)
      message = channel.render(company:, key: "appointment_reminder", data: reminder_data)

      expect { channel.deliver(delivery:, contact:, message:) }.to raise_error(Notifications::DeliveryFailed)
      expect(Notifications::WhatsappMessageRoute.count).to eq(0)
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
