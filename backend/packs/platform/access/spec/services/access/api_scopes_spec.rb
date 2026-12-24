require "rails_helper"

RSpec.describe Access::ApiScopes do
  let(:registry) { described_class.new }

  it "read:appointments da exactamente leer citas y servicios" do
    expect(Access.permissions_for_api_scopes([ "read:appointments" ])).to contain_exactly("appointments.appointment.read", "appointments.service.read")
  end

  it "write:appointments da crear y cambiar citas" do
    expect(Access.permissions_for_api_scopes([ "write:appointments" ])).to contain_exactly("appointments.appointment.create", "appointments.appointment.update")
  end

  it "ofrece solo los dos scopes de citas" do
    expect(Access.api_scopes.keys).to contain_exactly("read:appointments", "write:appointments")
  end

  it "rechaza un scope que apunta a permisos de la plataforma" do
    expect { registry.register("appointments", "read:appointments" => [ "platform.customer.read" ]) }.to raise_error(ArgumentError, /platform\.customer\.read/)
    expect { registry.register("platform", "read:platform" => [ "platform.customer.read" ]) }.to raise_error(ArgumentError)
  end

  it "registrar dos veces un módulo reemplaza" do
    registry.register("appointments", "read:appointments" => [ "appointments.appointment.read" ])
    registry.register("appointments", "read:appointments" => [ "appointments.service.read" ])

    expect(registry.permissions_for([ "read:appointments" ])).to eq([ "appointments.service.read" ])
  end

  it "un scope que ya no existe no concede nada" do
    expect(Access.permissions_for_api_scopes([ "read:billing" ])).to eq([])
  end
end
