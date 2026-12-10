require "rails_helper"

RSpec.describe Notifications::ImportConsent do
  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:) }
  let(:confirmer_id) { SecureRandom.uuid_v7 }
  let(:file) do
    <<~CSV
      nombre;telefono;correo;consentimiento_recordatorios;fuente_consentimiento
      Ana López;8800 0001;ana@correo.com;ambos;Formulario firmado 2025
      Luis Ruiz;8800 0002;;whatsapp;Lista de mostrador
      Eva Díaz;8800 0003;;;
    CSV
  end

  def import(consent_declared:, mode: "skip")
    with_tenant(organization) do
      batch = Imports::CreateBatch.call(kind: "customers", bytes: file, company_id: company.id, branch_id: branch.id, created_by_id: SecureRandom.uuid_v7)
      Imports::ConfirmBatch.call(batch:, duplicate_mode: mode, confirmed_by_id: confirmer_id, consent_declared:)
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

    expect([ call.call.granted, call.call.granted ]).to eq([ [ "whatsapp" ], [] ])
    expect(consents.size).to eq(1)
  end

  context "con un cliente que ya existía" do
    # Same data as the file's row: without the consent, the row changes nothing.
    def luis = @luis ||= create_in(organization, :customer, company:, full_name: "Luis Ruiz", phone_e164: "+50588000002")

    before { luis }

    def grant_and_withdraw(source)
      with_tenant(organization) do
        Notifications::Consent.grant(company:, customer: luis.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry")
        Notifications::Consent.revoke(company:, customer: luis.id, purpose: "appointment_reminders", channel: "whatsapp", source:)
      end
    end

    def luis_row(batch) = with_tenant(organization) { batch.rows.find_by!(row_number: 3) }

    it "no vuelve a otorgar un canal que el cliente retiró, y lo avisa en su fila", :aggregate_failures do
      grant_and_withdraw("staff_entry")

      batch = import(consent_declared: true, mode: "update")

      expect(consents.select { it.customer_id == luis.id }.map { [ it.source, it.revoke_source ] }).to eq([ [ "staff_entry", "staff_entry" ] ])
      expect(luis_row(batch).slice(:status, :error_codes))
        .to eq("status" => "skipped", "error_codes" => { "consentimiento_recordatorios" => "previously_withdrawn" })
    end

    it "un retiro por archivar no lo impide: el archivo restaura al cliente y registra lo declarado", :aggregate_failures do
      with_tenant(organization) do
        Notifications::Consent.grant(company:, customer: luis.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry")
        Customers::Archive.call(customer: luis.reload)
      end

      batch = import(consent_declared: true, mode: "update")

      current = consents.select { it.customer_id == luis.id && it.revoked_at.nil? }
      expect(current.map { [ it.channel, it.source ] }).to eq([ [ "whatsapp", "import" ] ])
      expect(luis_row(batch).slice(:status, :error_codes)).to eq("status" => "restored", "error_codes" => {})
    end
  end
end
