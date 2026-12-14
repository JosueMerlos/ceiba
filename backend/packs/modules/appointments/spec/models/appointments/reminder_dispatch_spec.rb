require "rails_helper"

RSpec.describe Appointments::ReminderDispatch do
  let(:organization) { create(:organization) }
  let(:appointment) { create_in(organization, :appointment) }

  around { |example| with_tenant(organization) { example.run } }

  # Its own savepoint: a violated constraint must not abort the example's transaction.
  def insert!(**attributes) = described_class.transaction(requires_new: true) { described_class.create!(**attributes) }

  def dispatch!(kind, key: "appointment:#{appointment.id}:#{kind}")
    insert!(company_id: appointment.company_id, appointment_id: appointment.id, kind:, idempotency_key: key)
  end

  it "un aviso por (cita, tipo): el segundo choca con la restricción única", :aggregate_failures do
    dispatch!("24h")

    expect { dispatch!("24h", key: "otra") }.to raise_error(ActiveRecord::RecordNotUnique)
    expect { dispatch!("2h") }.not_to raise_error
  end

  it "la clave de idempotencia es única por empresa" do
    dispatch!("24h", key: "k")
    other = create_in(organization, :appointment, professional: create(:professional, company: Tenancy::Directory.company!(appointment.company_id)))

    expect { insert!(company_id: other.company_id, appointment_id: other.id, kind: "2h", idempotency_key: "k") }
      .to raise_error(ActiveRecord::RecordNotUnique)
  end

  it "la cita debe ser de la misma empresa (FK compuesta)" do
    foreign_company = create(:company)

    expect { insert!(company_id: foreign_company.id, appointment_id: appointment.id, kind: "24h", idempotency_key: "x") }
      .to raise_error(ActiveRecord::InvalidForeignKey)
  end

  it "por defecto no consta que el visitante escribiera un correo" do
    expect(dispatch!("confirmation").email_given).to be(false)
  end
end
