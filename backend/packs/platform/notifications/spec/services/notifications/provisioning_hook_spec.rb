require "rails_helper"

RSpec.describe Notifications::ProvisioningHook do
  let(:attributes) do
    {
      organization: { name: "Grupo Prueba" },
      company: { name: "Salón Prueba", slug: "salon-prueba-notificaciones", business_type: "salon", currency: "NIO" },
      branch: { name: "Central", time_zone: "America/Managua" }
    }
  end

  def templates_of(result) = with_tenant(result.organization) { Notifications::Template.where(company_id: result.company.id).pluck(:key, :channel).sort }

  it "provisionar una organización siembra las plantillas de correo de su empresa" do
    result = Tenancy::ProvisionOrganization.call(**attributes)

    expect(templates_of(result)).to eq([ %w[appointment_confirmation email], %w[appointment_reminder email] ])
  end

  it "registrarlo otra vez no duplica el hook" do
    2.times { described_class.register }

    expect(Tenancy::ProvisionOrganization.hooks.count { |hook| hook == described_class }).to eq(1)
  end

  it "correr el hook dos veces no duplica las plantillas" do
    result = Tenancy::ProvisionOrganization.call(**attributes)
    with_tenant(result.organization) { described_class.call(result) }

    expect(templates_of(result).size).to eq(2)
  end

  it "la plantilla editada de la empresa reemplaza al texto de la plataforma" do
    organization = create(:organization)
    company = create_in(organization, :company)
    create_in(organization, :notification_template, company:, content: { "subject" => "Propio {{when_short}}", "title" => "T", "intro" => "I", "footer_reason" => "F" })

    message = with_tenant(organization) { Notifications::Templates.render(company:, key: "appointment_confirmation", channel: "email", data: { "when_short" => "hoy", "customer_first_name" => "Ana" }) }

    expect(message.subject).to eq("Propio hoy")
  end

  it "una empresa sin plantillas propias (añadida después) usa el texto de la plataforma" do
    organization = create(:organization)
    company = create_in(organization, :company, name: "Barbería")

    message = with_tenant(organization) { Notifications::Templates.render(company:, key: "appointment_confirmation", channel: "email", data: { "when_short" => "hoy", "customer_first_name" => "Ana" }) }

    expect(message.subject).to eq("Su cita quedó reservada: hoy")
  end
end
