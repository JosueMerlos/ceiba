require "rails_helper"

RSpec.describe Customers::Importer, "#apply" do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:declaration) { Imports::ConsentDeclaration.new(import_batch_id: SecureRandom.uuid_v7, declared_by_id: SecureRandom.uuid_v7) }
  let(:calls) { [] }

  # The recorder another pack registers by name; this one answers which channels became newly in force and which it
  # refused because the customer had withdrawn them.
  def register_recorder(granted: true, refused: [])
    probe_calls = calls
    result = Data.define(:granted, :refused)
    stub_const("ImportConsentProbe", Class.new do
      define_singleton_method(:call) do |**arguments|
        probe_calls.push(arguments)
        result.new(granted: granted ? arguments[:channels] - refused : [], refused:)
      end
    end)
    allow(Rails.configuration.x.customers).to receive(:import_consent_recorder).and_return(ImportConsentProbe)
  end

  def apply(mode:, declared: true, **cells)
    importer = described_class.new(company_id: company.id, consent: (declaration if declared))
    row = { "nombre" => "Ana López", "telefono" => "8800 0101", "correo" => nil, "notas" => nil,
            "consentimiento_recordatorios" => "whatsapp", "fuente_consentimiento" => "  Formulario 2025 " }.merge(cells.transform_keys(&:to_s))
    with_tenant(organization) do
      attributes, errors = importer.validate(row)
      raise "invalid fixture: #{errors}" if errors.any?

      importer.apply(attributes, mode:)
    end
  end

  def existing(**attributes) = create_in(organization, :customer, company:, full_name: "Ana López", phone_e164: "+50588000101", **attributes)
  def customer_ids = calls.map { it[:customer_id] }

  before { register_recorder }

  it "al crear el cliente registra su consentimiento con la evidencia del lote", :aggregate_failures do
    expect(apply(mode: "skip")).to eq(:created)

    created = with_tenant(organization) { Customers::Customer.find_by!(company_id: company.id).id }
    expect(calls).to eq([ { company_id: company.id, customer_id: created, channels: [ "whatsapp" ],
                            evidence: { import_batch_id: declaration.import_batch_id, actor_id: declaration.declared_by_id,
                                        declared_source: "Formulario 2025" } } ])
  end

  it "una fila sin consentimiento no registra nada" do
    apply(mode: "skip", consentimiento_recordatorios: nil)

    expect(calls).to eq([])
  end

  it "sin declaración no registra consentimiento aunque la fila lo traiga" do
    expect([ apply(mode: "skip", declared: false), calls ]).to eq([ :created, [] ])
  end

  it "saltar no toca al cliente existente ni registra su consentimiento, y lo avisa en la fila" do
    existing

    expect([ apply(mode: "skip"), calls ])
      .to eq([ Imports::AppliedRow.new(status: :skipped, notices: { "consentimiento_recordatorios" => "not_recorded_skipped" }), [] ])
  end

  it "saltar sin declaración no avisa nada: no había consentimiento que registrar" do
    existing

    expect(apply(mode: "skip", declared: false)).to eq(:skipped)
  end

  it "actualizar con consentimiento por correo usa el correo que el cliente ya tiene", :aggregate_failures do
    existing(email: "ana@ejemplo.com")

    expect(apply(mode: "update", consentimiento_recordatorios: "correo")).to eq(:updated)
    expect(calls.map { it[:channels] }).to eq([ %w[email] ])
  end

  it "un cliente que queda sin correo no recibe el canal de correo: se registra el resto y se avisa", :aggregate_failures do
    expect(apply(mode: "skip", consentimiento_recordatorios: "ambos"))
      .to eq(Imports::AppliedRow.new(status: :created, notices: { "correo" => "email_missing" }))
    expect(calls.map { it[:channels] }).to eq([ %w[whatsapp] ])
  end

  it "actualizar sin otros cambios registra el consentimiento y cuenta como actualizado" do
    customer = existing

    expect([ apply(mode: "update"), customer_ids ]).to eq([ :updated, [ customer.id ] ])
  end

  it "actualizar sin cambios, con el consentimiento ya vigente, sigue contando como omitido" do
    register_recorder(granted: false)
    existing

    expect(apply(mode: "update")).to eq(:skipped)
  end

  it "un canal que el cliente retiró se avisa en la fila, que igual se escribe" do
    register_recorder(granted: false, refused: [ "whatsapp" ])
    existing

    expect(apply(mode: "update"))
      .to eq(Imports::AppliedRow.new(status: :skipped, notices: { "consentimiento_recordatorios" => "previously_withdrawn" }))
  end

  it "sin correo y con WhatsApp retirado, la fila avisa las dos cosas" do
    register_recorder(granted: false, refused: [ "whatsapp" ])
    existing

    expect(apply(mode: "update", consentimiento_recordatorios: "ambos"))
      .to eq(Imports::AppliedRow.new(status: :skipped, notices: { "correo" => "email_missing", "consentimiento_recordatorios" => "previously_withdrawn" }))
  end

  it "el archivo restaura al archivado antes de registrar su consentimiento" do
    archived = existing(archived_at: 1.day.ago)

    expect(apply(mode: "update")).to eq(:restored)
    expect([ customer_ids, with_tenant(organization) { archived.reload.archived_at } ]).to eq([ [ archived.id ], nil ])
  end
end
