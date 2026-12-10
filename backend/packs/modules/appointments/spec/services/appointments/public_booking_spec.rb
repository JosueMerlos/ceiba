require "rails_helper"

RSpec.describe Appointments::PublicBooking do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:) }
  let(:service) { create_in(organization, :service, company:, duration_minutes: 30, price_minor: 20_000) }
  let(:professional) { create_in(organization, :professional, company:, display_name: "Rosa Martínez") }

  # Monday. The branch is in America/Managua (UTC-6, no DST), so 10:00 local is 16:00Z; the hours are 09:00-13:00 local.
  def starts_at = Time.utc(2026, 11, 16, 16)
  def now = Time.utc(2026, 11, 1)

  around { |example| with_tenant(organization) { example.run } }

  before do
    Modules::Enable.call(company:, key: "appointments")
    create(:weekly_schedule, branch:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
    create(:professional_branch_assignment, professional:, branch:)
    create(:professional_service, professional:, service:)
    create(:weekly_schedule, branch:, professional:, weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00")
  end

  def visitor(**overrides) = { full_name: "Mariela Castro", phone: "88772210", email: "mariela@correo.com" }.merge(overrides)

  def book(customer: visitor, **overrides)
    described_class.call(company:, branch:, services: [ service ], professional: Appointments::Availability::ProfessionalChoice.of(professional),
                         starts_at:, customer:, notes: nil, now:, **overrides)
  end

  def errors_of(**overrides)
    book(**overrides)
    raise "expected InvalidBooking"
  rescue Appointments::InvalidBooking => error
    error.errors
  end

  def rows = [ Customers::Customer.count, Appointments::Appointment.count ]

  it "reserva con origen public_booking, el profesional del hueco y un cliente nuevo con lo que escribió", :aggregate_failures do
    appointment = book

    customer = Customers::Customer.find(appointment.customer_id)
    expect(appointment.reload).to have_attributes(source: "public_booking", professional_id: professional.id, branch_id: branch.id, starts_at:,
                                                  created_by_type: "system")
    expect(customer).to have_attributes(full_name: "Mariela Castro", phone_e164: "+50588772210", email: "mariela@correo.com", company_id: company.id)
  end

  it "con un teléfono que ya es cliente reserva para ese cliente sin cambiar su nombre", :aggregate_failures do
    existing = create(:customer, company:, full_name: "Mariela Registrada", phone_e164: "+50588772210", email: nil)

    appointment = book(customer: visitor(full_name: "Otra Persona", email: nil))

    expect(appointment.customer_id).to eq(existing.id)
    expect(existing.reload.full_name).to eq("Mariela Registrada")
    expect(Customers::Customer.count).to eq(1)
  end

  it "si el hueco ya se ocupó, no deja un cliente nuevo huérfano" do
    other = create(:customer, company:, phone_e164: "+50557001122")
    Appointments::Book.call(company:, branch:, customer_id: other.id, services: [ service ], professional: Appointments::Availability::ProfessionalChoice.of(professional),
                            starts_at:, source: "panel", actor: nil, now:)

    expect { expect { book }.to raise_error(Appointments::SlotUnavailable) }.not_to(change { rows })
  end

  describe "valida los datos del visitante antes de buscarlo" do
    {
      "nombre de un carácter" => [ { full_name: " M " }, { field: :"customer.full_name", code: :too_short } ],
      "nombre en blanco" => [ { full_name: "   " }, { field: :"customer.full_name", code: :blank } ],
      "nombre de más de 120 caracteres" => [ { full_name: "M" * 121 }, { field: :"customer.full_name", code: :too_long } ],
      "teléfono de 7 dígitos" => [ { phone: "8877221" }, { field: :"customer.phone", code: :invalid } ],
      "teléfono en blanco" => [ { phone: "" }, { field: :"customer.phone", code: :blank } ],
      "correo mal formado" => [ { email: "mariela@" }, { field: :"customer.email", code: :invalid } ],
      "correo de más de 254 caracteres" => [ { email: "#{'a' * 250}@c.com" }, { field: :"customer.email", code: :too_long } ]
    }.each do |label, (input, error)|
      it "rechaza #{label} sin crear nada" do
        expect { expect(errors_of(customer: visitor(**input))).to include(error) }.not_to(change { rows })
      end
    end

    it "responde igual con un teléfono nuevo que con uno que ya es cliente" do
      new_phone = errors_of(customer: visitor(full_name: "M" * 121))
      create(:customer, company:, phone_e164: "+50588772210")

      expect(errors_of(customer: visitor(full_name: "M" * 121))).to eq(new_phone)
    end

    it "acepta un correo vacío como ausente" do
      appointment = book(customer: visitor(email: "  "))

      expect(Customers::Customer.find(appointment.customer_id).email).to be_nil
    end
  end

  describe "consentimiento de recordatorios por canal" do
    def evidence = { ip: "190.212.10.4", user_agent: "Mozilla/5.0" }

    def consent(appointment, channel)
      Notifications::Consent.current(company:, customer: appointment.customer_id, purpose: "appointment_reminders", channel:)
    end

    def channels(appointment) = %w[whatsapp email].select { consent(appointment, it) }

    it "sin casillas marcadas no registra ningún consentimiento" do
      expect(channels(book(reminders: { whatsapp: false, email: false }, evidence:))).to be_empty
    end

    it "con correo y solo la casilla de correo lo registra por correo y no por WhatsApp", :aggregate_failures do
      appointment = book(reminders: { whatsapp: false, email: true }, evidence:)
      record = consent(appointment, "email")

      expect(channels(appointment)).to eq(%w[email])
      expect(record.source).to eq("public_booking")
      expect(Notifications::CustomerConsent.find(record.id).evidence).to eq("ip" => "190.212.10.4", "user_agent" => "Mozilla/5.0")
    end

    it "con solo WhatsApp lo registra por WhatsApp" do
      expect(channels(book(reminders: { whatsapp: true, email: false }, evidence:))).to eq(%w[whatsapp])
    end

    it "rechaza la casilla de correo sin correo escrito, sin crear nada" do
      expect do
        expect(errors_of(customer: visitor(email: nil), reminders: { email: true })).to include(field: :"reminders.email", code: :email_required)
      end.not_to(change { rows })
    end

    it "no deja consentimientos si el hueco ya estaba tomado" do
      book(customer: visitor(phone: "88770000"))

      expect { book(reminders: { whatsapp: true, email: true }, evidence:) }.to raise_error(Appointments::SlotUnavailable)
      expect(Notifications::CustomerConsent.count).to eq(0)
    end

    it "al cliente sin correo le guarda el escrito y registra el consentimiento por correo" do
      create(:customer, company:, phone_e164: "+50588772210", email: nil)

      expect(channels(book(reminders: { whatsapp: true, email: true }, evidence:))).to eq(%w[whatsapp email])
    end

    it "al cliente con otro correo no le registra consentimiento por correo ni le cambia el correo", :aggregate_failures do
      customer = create(:customer, company:, phone_e164: "+50588772210", email: "registrado@correo.com")

      appointment = book(reminders: { whatsapp: true, email: true }, evidence:)

      expect(channels(appointment)).to eq(%w[whatsapp])
      expect(customer.reload.email).to eq("registrado@correo.com")
    end

    {
      "nuevo" => nil,
      "sin correo" => { email: nil },
      "archivado" => { email: "viejo@correo.com", archived_at: Time.utc(2026, 10, 1) }
    }.each do |label, existing|
      it "a un cliente #{label} que escribe el correo con mayúsculas le registra el consentimiento por correo" do
        create(:customer, company:, phone_e164: "+50588772210", **existing) if existing

        expect(channels(book(customer: visitor(email: "Mariela@Correo.com"), reminders: { email: true }, evidence:))).to eq(%w[email])
      end
    end

    def withdrawn(customer, channel, source)
      Notifications::Consent.grant(company:, customer: customer.id, purpose: "appointment_reminders", channel:, source: "staff_entry")
      Notifications::Consent.revoke(company:, customer: customer.id, purpose: "appointment_reminders", channel:, source:)
    end

    %w[self_service staff_entry].each do |source|
      it "no vuelve a otorgar un canal que se retiró (#{source}), y responde igual" do
        customer = create(:customer, company:, phone_e164: "+50588772210", email: "mariela@correo.com")
        withdrawn(customer, "whatsapp", source)

        expect(channels(book(reminders: { whatsapp: true, email: true }, evidence:))).to eq(%w[email])
      end
    end

    it "vuelve a otorgar un canal que solo se retiró al archivar al cliente" do
      customer = create(:customer, company:, phone_e164: "+50588772210", email: "mariela@correo.com")
      withdrawn(customer, "whatsapp", "archive")

      expect(channels(book(reminders: { whatsapp: true }, evidence:))).to eq(%w[whatsapp])
    end

    it "al cliente con el mismo correo, con otras mayúsculas, le registra el consentimiento por correo" do
      create(:customer, company:, phone_e164: "+50588772210", email: "mariela@correo.com")

      expect(channels(book(customer: visitor(email: "Mariela@Correo.com"), reminders: { email: true }, evidence:))).to eq(%w[email])
    end
  end
end
