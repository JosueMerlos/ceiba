require "rails_helper"

RSpec.describe Access::ApiKeyAuthentication do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:generated) { Access::ApiKeys::Token.generate }
  let!(:key) { issue }

  def issue(**attributes)
    create_in(organization, :api_key, token_digest: generated.digest, prefix: generated.prefix, **attributes)
  end

  def queries_of(&)
    queries = []
    subscriber = ->(*, payload) { queries << payload[:sql] unless payload[:name] == "SCHEMA" || payload[:cached] }
    ActiveSupport::Notifications.subscribed(subscriber, "sql.active_record", &)
    queries
  end

  it "encuentra la clave por su token, sin contexto de organización" do
    principal = described_class.call(generated.token)

    expect([ principal.id, principal.organization_id, principal.kind ]).to eq([ key.id, organization.id, :api_key ])
  end

  it "no encuentra una revocada, una apagada ni una desconocida" do
    unknown = Access::ApiKeys::Token.generate.token
    expect(described_class.call(unknown)).to be_nil

    with_tenant(organization) { key.update!(expires_at: 1.second.ago) }
    expect(described_class.call(generated.token)).to be_nil

    with_tenant(organization) { key.update!(expires_at: nil, revoked_at: Time.current) }
    expect(described_class.call(generated.token)).to be_nil
  end

  it "no consulta la base con un formato inválido" do
    queries = queries_of do
      [ nil, "", "cb_live_corto", "sk_live_#{'a' * 32}", "cb_live_#{'a' * 33}", "cb_live_#{'a' * 31}'" ].each { expect(described_class.call(it)).to be_nil }
    end

    expect(queries).to eq([])
  end

  it "anota el último uso como mucho una vez por minuto" do
    freeze_time do
      principal = described_class.call(generated.token)
      described_class.record_use(principal)
      first = with_tenant(organization) { key.reload.last_used_at }

      travel 59.seconds
      described_class.record_use(principal)
      expect(with_tenant(organization) { key.reload.last_used_at }).to eq(first)

      travel 2.seconds
      described_class.record_use(principal)
      expect(with_tenant(organization) { key.reload.last_used_at }).to eq(first + 61.seconds)
    end
  end
end
