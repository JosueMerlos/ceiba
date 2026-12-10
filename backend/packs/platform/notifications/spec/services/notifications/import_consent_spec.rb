require "rails_helper"

RSpec.describe Notifications::ImportConsent do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:) }
  let(:uploader_id) { SecureRandom.uuid_v7 }
  let(:confirmer_id) { SecureRandom.uuid_v7 }
  let(:file) do
    <<~CSV
      nombre;telefono;correo;consentimiento_recordatorios;fuente_consentimiento
      Ana López;8800 0001;ana@correo.com;ambos;Formulario firmado 2025
      Luis Ruiz;8800 0002;;whatsapp;Lista de mostrador
      Eva Díaz;8800 0003;;;
    CSV
  end

  def import(consent_declared:)
    with_tenant(organization) do
      batch = Imports::CreateBatch.call(kind: "customers", bytes: file, company_id: company.id, branch_id: branch.id, created_by_id: uploader_id)
      Imports::ConfirmBatch.call(batch:, duplicate_mode: "skip", confirmed_by_id: confirmer_id, consent_declared:)
      3.times { Imports::ProcessChunk.call(batch_id: batch.id) }
      batch.reload
    end
  end

  def consents = with_tenant(organization) { Notifications::CustomerConsent.order(:channel).to_a }
  def customer_id(phone) = with_tenant(organization) { Customers::Customer.find_by!(company_id: company.id, phone_e164: phone).id }

  it "con la declaración, cada canal de la fila queda vigente con fuente «import» y la evidencia del lote", :aggregate_failures do
    batch = import(consent_declared: true)

    expect(consents.map { [ it.customer_id, it.channel, it.source ] }).to contain_exactly(
      [ customer_id("+50588000001"), "email", "import" ], [ customer_id("+50588000001"), "whatsapp", "import" ],
      [ customer_id("+50588000002"), "whatsapp", "import" ]
    )
    expect(consents.find { it.customer_id == customer_id("+50588000002") }.evidence)
      .to eq("import_batch_id" => batch.id, "actor_id" => confirmer_id, "declared_source" => "Lista de mostrador")
    expect(batch.created_count).to eq(3)
  end

  it "sin la declaración ningún cliente importado queda con consentimiento" do
    batch = import(consent_declared: false)

    expect([ consents, batch.created_count ]).to eq([ [], 3 ])
  end

  it "otorgar lo ya vigente no crea otra fila y dice que no cambió nada" do
    contact = create_in(organization, :customer, company:, phone_e164: "+50588000009")
    evidence = { import_batch_id: SecureRandom.uuid_v7, actor_id: confirmer_id, declared_source: "Formulario" }
    call = -> { with_tenant(organization) { described_class.call(company_id: company.id, customer_id: contact.id, channels: [ "whatsapp" ], evidence:) } }

    expect([ call.call, call.call ]).to eq([ true, false ])
    expect(consents.size).to eq(1)
  end
end
