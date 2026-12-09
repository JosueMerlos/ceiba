require "rails_helper"

RSpec.describe Notifications::Mailer do
  include BrandingImages

  let(:organization) { create(:organization) }
  let(:customer) { create_in(organization, :customer, company:, full_name: "Mariela Pérez", email: "mariela@correo.com") }
  let(:data) do
    {
      "when_short" => "jueves 10 de diciembre, 10:15 a. m.",
      "details" => [ [ "Cuándo", "Jueves 10 de diciembre, 10:15 a. m. a 12:30 p. m." ], [ "Con", "Rosa Martínez" ] ],
      "action" => { "label" => "Ver o cambiar mi cita", "url" => "https://ceiba.app/c/abc" },
      "note" => "Total C$ 1,550, se paga en el local."
    }
  end

  before { ActionMailer::Base.deliveries.clear }

  def send_confirmation(payload = data)
    with_tenant(organization) do
      Notifications.deliver(template: "appointment_confirmation", company:, customer: customer.id, data: payload, purpose: "appointment_confirmation",
                            idempotency_key: SecureRandom.uuid)
      Events::OutboxEvent.where(name: "platform.notification_requested.v1").find_each { |event| Events::DeliverJob.new.perform(event.id, "notifications.send") }
    end
    ActionMailer::Base.deliveries.sole
  end

  context "con logo, nombre de marca y color" do
    let(:company) { create_in(organization, :company, name: "Rosa SA", brand_name: "Estética Rosa", primary_color: "#8A3A6B") }

    before { attach_branding_image(organization, company) }

    it "el remitente visible es el nombre de la empresa y el logo aparece con URL absoluta", :aggregate_failures do
      mail = send_confirmation
      html = mail.html_part.body.decoded

      expect(mail[:from].display_names).to eq([ "Estética Rosa" ])
      expect(mail.from).to eq([ Notifications::Settings.from_address ])
      expect(html).to match(%r{<img[^>]+src="http://example\.com/api/storage/representations/proxy/[^"]+/logo\.webp"[^>]*alt="Estética Rosa"})
      expect(html).to include("background-color:#8A3A6B")
      expect(html).to include("Enviado con Ceiba en nombre de Estética Rosa.")
    end
  end

  context "sin marca propia" do
    let(:company) { create_in(organization, :company, name: "Barbería Don Pepe") }

    it "usa el nombre de la empresa, sus iniciales y el verde de Ceiba", :aggregate_failures do
      mail = send_confirmation
      html = mail.html_part.body.decoded

      expect(mail[:from].display_names).to eq([ "Barbería Don Pepe" ])
      expect(html).not_to include("<img")
      expect(html).to include(">BD<")
      expect(html).to include("background-color:#1D6C4E")
    end

    it "la confirmación por defecto coincide con la instantánea del tablero" do
      html = send_confirmation.html_part.body.decoded
      snapshot = Rails.root.join("packs/platform/notifications/spec/fixtures/notifications/confirmation.html")
      # A deliberate change to the email regenerates it with UPDATE_SNAPSHOTS=1; the diff is then reviewed like code.
      snapshot.write(html) if ENV["UPDATE_SNAPSHOTS"]

      expect(html).to eq(snapshot.read)
    end

    it "una fila de detalle puede llevar un enlace con el color de marca, como «Cómo llegar»", :aggregate_failures do
      where = [ "Dónde", "Plaza El Sol, Managua", { "label" => "Cómo llegar", "url" => "https://maps.example/sol" } ]
      mail = send_confirmation(data.merge("details" => [ *data["details"], where ]))

      expect(mail.html_part.body.decoded).to include('<a href="https://maps.example/sol" style="color:#1D6C4E;font-weight:700;font-size:14px">Cómo llegar</a>')
      expect(mail.text_part.body.decoded).to include("Dónde: Plaza El Sol, Managua\nCómo llegar: https://maps.example/sol")
    end

    it "descarta los enlaces que no son http(s), en las filas y en el botón", :aggregate_failures do
      html = send_confirmation(data.merge("details" => [ [ "Dónde", "Plaza", { "label" => "Mapa", "url" => "javascript:alert(1)" } ] ],
                                          "action" => { "label" => "Ver", "url" => "javascript:alert(1)" })).html_part.body.decoded

      expect(html).not_to include("javascript:")
      expect(html).to include(">Plaza<").and(satisfy { |body| !body.include?(">Mapa<") && !body.include?(">Ver<") })
    end

    it "escapa el HTML de los datos" do
      html = send_confirmation(data.merge("note" => "<script>alert(1)</script> \"x\"")).html_part.body.decoded

      expect(html).to include("&lt;script&gt;alert(1)&lt;/script&gt; &quot;x&quot;").and(satisfy { |body| !body.include?("<script>") })
    end
  end

  context "con un nombre de marca con comillas, < y saltos de línea" do
    let(:company) { create_in(organization, :company, name: "X", brand_name: "Rosa \"La\" <Bella>\nBcc: otro@x.com") }

    it "el remitente queda bien formado, sin cabeceras inyectadas", :aggregate_failures do
      mail = send_confirmation

      expect(mail[:from].display_names).to eq([ "Rosa \"La\" <Bella> Bcc: otro@x.com" ])
      expect(mail.bcc).to be_nil
      expect(mail.from).to eq([ Notifications::Settings.from_address ])
    end
  end
end
