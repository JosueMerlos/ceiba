require "rails_helper"

RSpec.describe Imports::ProcessChunk do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:branch) { create_in(organization, :branch, company:) }
  let(:user_id) { SecureRandom.uuid_v7 }
  let(:confirmer_id) { SecureRandom.uuid_v7 }

  def reloaded(batch) = with_tenant(organization) { batch.reload }

  def csv(count, offset: 0)
    ([ "nombre;telefono" ] + Array.new(count) { |index| format("Persona %d;8800 %04d", index, index + offset + 1) }).join("\n")
  end

  def upload(bytes)
    with_tenant(organization) { Imports::CreateBatch.call(kind: "customers", bytes:, company_id: company.id, branch_id: branch.id, created_by_id: user_id) }
  end

  def confirm(batch, mode: "skip", consent_declared: false)
    with_tenant(organization) { Imports::ConfirmBatch.call(batch: batch.reload, duplicate_mode: mode, confirmed_by_id: confirmer_id, consent_declared:) }
  end

  def process(batch) = with_tenant(organization) { described_class.call(batch_id: batch.id) }

  def drain(batch)
    10.times do
      process(batch)
      break unless with_tenant(organization) { batch.reload.running? }
    end
    with_tenant(organization) { batch.reload }
  end

  def chunk_events(batch)
    with_tenant(organization) { Events::OutboxEvent.where(name: "platform.import_chunk_requested.v1").select { it.payload["import_batch_id"] == batch.id }.size }
  end

  def customers_count = with_tenant(organization) { Customers::Customer.where(company_id: company.id).count }

  describe Imports::ConfirmBatch do
    it "encola el lote con el modo elegido, publica el primer tramo y audita la confirmación" do
      batch = upload(csv(3))

      confirm(batch)

      expect([ reloaded(batch).status, batch.duplicate_mode, batch.confirmed_at.present? ]).to eq([ "queued", "skip", true ])
      expect(chunk_events(batch)).to eq(1)
      expect(with_tenant(organization) { Audit::Event.where(action: "import.confirmed", auditable_id: batch.id).pluck(:metadata) })
        .to eq([ { "kind" => "customers", "duplicate_mode" => "skip", "ready_count" => 3, "consent_declared" => false } ])
    end

    it "con columnas de consentimiento guarda la declaración de quien confirma y la audita" do
      batch = upload("nombre;telefono;consentimiento_recordatorios;fuente_consentimiento\nAna;8800 0001;whatsapp;Formulario")

      declared_at = Time.utc(2026, 12, 9, 15, 30)
      travel_to(declared_at) { confirm(batch, consent_declared: true) }

      expect(reloaded(batch).consent_declared_at).to eq(declared_at)
      expect(with_tenant(organization) { Audit::Event.find_by(action: "import.confirmed", auditable_id: batch.id).metadata["consent_declared"] }).to be(true)
    end

    it "sin columnas de consentimiento la declaración no aplica y no se guarda" do
      batch = upload(csv(1))

      confirm(batch, consent_declared: true)

      expect([ reloaded(batch).consent_declared_at, batch.importer.consent ]).to eq([ nil, nil ])
    end

    it "no se confirma dos veces" do
      batch = upload(csv(1))
      confirm(batch)

      expect { confirm(batch) }.to raise_error(Imports::NotConfirmable)
      expect(chunk_events(batch)).to eq(1)
    end

    it "no se confirma una previsualización vencida" do
      batch = upload(csv(1))

      travel(Imports::Batch::PREVIEW_TTL + 1.second) { expect { confirm(batch) }.to raise_error(Imports::NotConfirmable) }
    end

    it "rechaza un modo que el tipo no admite" do
      expect { confirm(upload(csv(1)), mode: "merge") }.to raise_error(Imports::DuplicateModeNotAllowed)
    end

    it "rechaza confirmar un lote sin filas listas" do
      batch = upload("nombre;telefono\nAna;12\n")

      expect { confirm(batch) }.to raise_error(Imports::NothingToImport)
    end

    it "no deja correr dos lotes del mismo tipo a la vez en la empresa" do
      confirm(upload(csv(1)))
      second = upload(csv(1, offset: 10))

      expect { confirm(second) }.to raise_error(Imports::AlreadyRunning)
      expect(reloaded(second).status).to eq("previewed")
    end
  end

  it "procesa por tramos: cada entrega aplica un tramo, deja el progreso visible y pide el siguiente" do
    stub_const("Imports::ProcessChunk::CHUNK_SIZE", 2)
    batch = upload(csv(5))
    confirm(batch)

    process(batch)

    expect([ reloaded(batch).status, batch.created_count, batch.ready_count ]).to eq([ "processing", 2, 3 ])
    expect(chunk_events(batch)).to eq(2)
  end

  context "al terminar" do
    def drain_mixed
      stub_const("Imports::ProcessChunk::CHUNK_SIZE", 2)
      drain(upload("nombre;telefono\nAna;8800 0001\nMal;12\nBea;8800 0002\nCarla;8800 0003\n").tap { confirm(it) })
    end

    it "cuenta cada resultado y conserva solo los códigos de las rechazadas" do
      done = drain_mixed

      expect([ done.status, done.created_count, done.rejected_count, done.ready_count, done.finished_at.present? ]).to eq([ "completed", 3, 1, 0, true ])
      expect(with_tenant(organization) { done.rows.where(status: "rejected").pluck(:error_codes) }).to eq([ { "telefono" => "invalid" } ])
    end

    it "borra el contenido de todas las filas y audita como quien confirmó, no como quien subió el archivo" do
      done = drain_mixed

      expect(with_tenant(organization) { done.rows.pluck(:payload).compact }).to be_empty
      expect(with_tenant(organization) { Audit::Event.where(action: %w[customer.created import.completed]).pluck(:actor_type, :actor_id).uniq }).to eq([ [ "user", confirmer_id ] ])
    end
  end

  it "importar dos veces el mismo archivo con saltar duplicados no duplica clientes" do
    first = drain(upload(csv(20)).tap { confirm(it) })
    second = drain(upload(csv(20)).tap { confirm(it) })

    expect(customers_count).to eq(20)
    expect([ first.created_count, second.created_count, second.skipped_count ]).to eq([ 20, 0, 20 ])
  end

  it "un error inesperado de la base en una fila la deja fallida sin el mensaje y sigue con las demás" do
    batch = upload(csv(3)).tap { confirm(it) }
    original = Customers::Importer.instance_method(:apply)
    allow_any_instance_of(Customers::Importer).to receive(:apply) do |importer, attributes, mode:| # rubocop:disable RSpec/AnyInstance
      raise ActiveRecord::StatementInvalid, "Failing row contains (Persona 1, +50588000002)" if attributes[:full_name] == "Persona 1"

      original.bind_call(importer, attributes, mode:)
    end

    done = drain(batch)

    expect([ done.status, done.created_count, done.failed_count ]).to eq([ "completed", 2, 1 ])
    expect(with_tenant(organization) { done.rows.where(status: "failed").pluck(:error_codes) }).to eq([ { "base" => "invalid" } ])
  end

  it "una entrega repetida de un tramo ya aplicado no aplica ni cuenta de nuevo" do
    batch = upload(csv(3))
    confirm(batch)
    done = drain(batch)

    process(batch)

    expect([ customers_count, reloaded(done).created_count, done.status ]).to eq([ 3, 3, "completed" ])
  end

  it "ignora un lote que no está en curso o que no existe" do
    batch = upload(csv(1))

    process(batch)
    with_tenant(organization) { described_class.call(batch_id: SecureRandom.uuid_v7) }

    expect([ reloaded(batch).status, customers_count ]).to eq([ "previewed", 0 ])
  end
end
