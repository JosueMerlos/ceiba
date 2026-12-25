require "rails_helper"

# A plain create_table plus organization_id would have no RLS or composite FK; this guard catches it.
RSpec.describe Database::TenantTables, :tenant_schema do
  # table => reason. An exemption needs a written reason and review.
  let(:exempt) do
    { "whatsapp_message_routes" => "global por diseño: el webhook de WhatsApp la lee para SABER a qué tenant va un estado o una respuesta; " \
                                   "organization_id es el dato de enrutamiento, no un aislamiento",
      "platform_audit_events" => "auditoría global del operador: organization_id dice sobre qué organización actuó, no a quién pertenece la fila",
      "platform_access_grants" => "grant del operador de plataforma: organization_id dice qué organización abre, no a quién pertenece la fila" }
  end

  it "el esquema real es consistente: organization_id <=> tabla registrada" do
    problems = described_class.inconsistencies(ActiveRecord::Base.connection, exempt: exempt.keys)

    expect(problems).to eq(unregistered: [], without_organization_id: [])
  end

  it "el esquema real tiene la seguridad por filas activa en cada tabla tenant" do
    expect(described_class.rls_enabled).to eq(described_class.names)
  end

  it "detecta una tabla tenant con la seguridad por filas desactivada" do
    with_tenant_schema do |owner|
      owner.create_tenant_table(:branches)
      owner.disable_tenant_rls(:branches)

      expect(described_class.names(owner) - described_class.rls_enabled(owner)).to eq([ "branches" ])
    end
  end

  it "detecta una tabla con organization_id creada con create_table normal" do
    with_tenant_schema do |owner|
      owner.create_table(:sneaky) { |t| t.uuid :organization_id }

      expect(described_class.inconsistencies(owner)).to include(unregistered: [ "sneaky" ])
    end
  end

  it "detecta una tabla registrada a la que le falta organization_id" do
    with_tenant_schema do |owner|
      owner.create_table(:odd)
      owner.execute("CREATE POLICY tenant_isolation ON odd USING (true)")

      expect(described_class.inconsistencies(owner)).to include(without_organization_id: [ "odd" ])
    end
  end

  it "ve también las tablas sin privilegios para el rol de la aplicación (no depende de information_schema)" do
    OwnerConnection.with do |owner|
      owner.execute("DROP TABLE IF EXISTS sneaky_ungranted")
      owner.execute("CREATE TABLE sneaky_ungranted (organization_id uuid)")
      owner.execute("REVOKE ALL ON sneaky_ungranted FROM app_user")
      begin
        expect(described_class.inconsistencies(ActiveRecord::Base.connection, exempt: exempt.keys)).to include(unregistered: [ "sneaky_ungranted" ])
      ensure
        owner.execute("DROP TABLE IF EXISTS sneaky_ungranted")
      end
    end
  end

  it "respeta las exenciones" do
    with_tenant_schema do |owner|
      owner.create_table(:sneaky) { |t| t.uuid :organization_id }

      expect(described_class.inconsistencies(owner, exempt: [ "sneaky" ])).to eq(unregistered: [], without_organization_id: [])
    end
  end

  it "no marca las tablas tenant bien creadas ni organizations" do
    with_tenant_schema do |owner|
      owner.create_tenant_table(:branches)

      expect(described_class.inconsistencies(owner)).to eq(unregistered: [], without_organization_id: [])
    end
  end
end
