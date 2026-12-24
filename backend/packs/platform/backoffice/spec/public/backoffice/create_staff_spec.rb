require "rails_helper"

RSpec.describe Backoffice::CreateStaff do
  def create_staff(**overrides)
    described_class.call(email: "nueva@ceiba.test", full_name: "Nueva Operadora", password: "una-clave-bien-larga", **overrides)
  end

  it "crea un operador activo, sin secreto ni 2FA activado" do
    create_staff

    staff = Backoffice::Staff.find_by!(email: "nueva@ceiba.test")
    expect([ staff.active, staff.totp_secret, staff.totp_enabled_at ]).to eq([ true, nil, nil ])
    expect(staff.authenticate("una-clave-bien-larga")).to be_truthy
  end

  it "rechaza una contraseña de menos de 12 caracteres sin crear nada" do
    expect { create_staff(password: "corta") }.to raise_error(ActiveRecord::RecordInvalid)
    expect(Backoffice::Staff.count).to eq(0)
  end

  it "falla si el correo ya existe, aunque cambien las mayúsculas" do
    create_staff

    expect { create_staff(email: "NUEVA@ceiba.test") }.to raise_error(ActiveRecord::RecordInvalid)
    expect(Backoffice::Staff.count).to eq(1)
  end
end
