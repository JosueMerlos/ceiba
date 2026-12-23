require "rails_helper"

RSpec.describe Backoffice::Staff do
  def column(staff, name)
    described_class.connection.select_value("SELECT #{name} FROM platform_staff WHERE id = '#{staff.id}'")
  end

  it "el correo se normaliza y es único sin distinguir mayúsculas" do
    create(:platform_staff, email: "  Operador@Ceiba.TEST ")

    expect(described_class.last.email).to eq("operador@ceiba.test")
    expect(build(:platform_staff, email: "OPERADOR@ceiba.test")).not_to be_valid
  end

  it "exige nombre, correo válido y una contraseña de 12 caracteres" do
    staff = described_class.new(email: "no-es-un-correo", password: "corta")
    staff.valid?

    expect(staff.errors.attribute_names).to include(:email, :full_name, :password)
  end

  it "guarda el secreto TOTP cifrado en la columna" do
    staff = create(:platform_staff, totp_secret: "JBSWY3DPEHPK3PXP")

    expect(column(staff, "totp_secret")).not_to include("JBSWY3DPEHPK3PXP")
    expect(staff.reload.totp_secret).to eq("JBSWY3DPEHPK3PXP")
  end

  it "sabe si tiene el 2FA activado" do
    staff = create(:platform_staff, totp_secret: "JBSWY3DPEHPK3PXP")

    expect(staff).not_to be_totp_enabled
    staff.totp_enabled_at = Time.current
    expect(staff).to be_totp_enabled
  end
end
