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
end
