require "rails_helper"

RSpec.describe Access::ApiKey do
  let(:organization) { create(:organization) }

  around { |example| with_tenant(organization) { example.run } }

  # A rejected statement aborts its transaction: the savepoint keeps the tenancy one usable.
  def in_savepoint(&) = ApplicationRecord.transaction(requires_new: true, &)

  it "es inválida sin nombre, con más de 60 caracteres o con caracteres de control" do
    names = [ "", "a" * 61, "web\nsite" ]

    expect(names.map { build(:api_key, name: it).valid? }).to eq([ false, false, false ])
    expect(build(:api_key, name: "a" * 60)).to be_valid
  end

  it "es inválida sin scopes" do
    expect(build(:api_key, scopes: [])).not_to be_valid
  end

  it "la base rechaza dos claves con la misma huella" do
    create(:api_key, token_digest: "a" * 64)

    expect { in_savepoint { create(:api_key, token_digest: "a" * 64) } }.to raise_error(ActiveRecord::RecordNotUnique)
  end

  it "la base rechaza una lista de scopes vacía aunque se salte la validación" do
    expect { in_savepoint { build(:api_key, scopes: []).save!(validate: false) } }.to raise_error(ActiveRecord::StatementInvalid, /chk_api_keys_scopes/)
  end

  it "active excluye las apagadas y las revocadas, no las que están por apagarse" do
    alive = create(:api_key)
    ending = create(:api_key, expires_at: 1.minute.from_now)
    create(:api_key, expires_at: 1.minute.ago)
    create(:api_key, revoked_at: 1.minute.ago)

    expect(described_class.active).to contain_exactly(alive, ending)
  end

  it "guarda solo la huella SHA-256 del token" do
    expect(described_class.digest("cb_live_abc")).to eq(Digest::SHA256.hexdigest("cb_live_abc"))
  end

  describe "#scopes" do
    it "rechaza un scope desconocido" do
      expect(build(:api_key, scopes: [ "read:appointments", "read:billing" ])).not_to be_valid
    end

    it "rechaza escribir sin leer el mismo módulo" do
      expect(build(:api_key, scopes: [ "write:appointments" ])).not_to be_valid
      expect(build(:api_key, scopes: [ "read:appointments", "write:appointments" ])).to be_valid
    end
  end
end
