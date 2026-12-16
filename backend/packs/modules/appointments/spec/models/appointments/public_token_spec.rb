require "rails_helper"

RSpec.describe Appointments::PublicToken do
  let(:organization) { create(:organization) }
  let(:appointment) { create_in(organization, :appointment) }

  around { |example| with_tenant(organization) { example.run } }

  # Its own savepoint: a violated constraint must not abort the example's transaction.
  def insert!(**attributes) = described_class.transaction(requires_new: true) { described_class.create!(**attributes) }

  def token!(**overrides)
    insert!(company_id: appointment.company_id, appointment_id: appointment.id, token_digest: SecureRandom.hex(32),
            purpose: "manage_appointment", origin: "message", expires_at: appointment.starts_at + 24.hours, **overrides)
  end

  it "el digest es único: dos filas con el mismo digest chocan" do
    token!(token_digest: "a" * 64)

    expect { token!(token_digest: "a" * 64) }.to raise_error(ActiveRecord::RecordNotUnique)
  end

  it "solo admite el propósito manage_appointment y los orígenes message y booking", :aggregate_failures do
    expect { token!(purpose: "login") }.to raise_error(ActiveRecord::StatementInvalid, /chk_public_tokens_purpose/)
    expect { token!(origin: "panel") }.to raise_error(ActiveRecord::StatementInvalid, /chk_public_tokens_origin/)
    expect { token!(origin: "booking") }.not_to raise_error
  end

  it "la cita debe ser de la misma empresa (FK compuesta)" do
    foreign_company = create(:company)

    expect { token!(company_id: foreign_company.id) }.to raise_error(ActiveRecord::InvalidForeignKey)
  end

  it "se borra con su cita (on_delete cascade)" do
    token!

    expect { Appointments::Appointment.where(id: appointment.id).delete_all }.to change(described_class, :count).by(-1)
  end
end
