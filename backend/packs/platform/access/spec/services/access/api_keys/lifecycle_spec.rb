require "rails_helper"

RSpec.describe Access::ApiKeys::Create do
  include ActiveSupport::Testing::TimeHelpers

  let(:world) { build_access_world }
  let(:owner) { user_with_role("org_owner", world) }
  let(:actor) { access_principal_for(owner, world.organization) }

  around { |example| freeze_time { example.run } }

  before { enable_two_factor(owner) }

  def enable_two_factor(user) = Identity::UserTotpCredential.create!(user_id: user.id, secret: ROTP::Base32.random, enabled_at: Time.current)
  def inside(&) = with_tenant(world.organization, &)
  def issue(name: "Sitio web", scopes: [ "read:appointments" ], by: actor) = inside { described_class.call(actor: by, name:, scopes:) }
  def rotate(id, by: actor) = inside { Access::ApiKeys::Rotate.call(actor: by, id:) }
  def revoke(id) = inside { Access::ApiKeys::Revoke.call(actor:, id:) }
  def audit_rows = inside { ApplicationRecord.connection.select_all("SELECT action, after, before, metadata FROM audit_events WHERE action LIKE 'api_key.%' ORDER BY created_at, id").to_a }

  it "crea la clave y devuelve el token una sola vez, sin guardarlo" do
    issued = issue

    expect(issued.token).to start_with("cb_live_")
    expect(issued.key).to have_attributes(token_digest: Access::ApiKey.digest(issued.token), created_by_user_id: owner.id, expires_at: nil)
    stored = inside { ApplicationRecord.connection.select_all("SELECT * FROM api_keys").to_a }
    expect([ stored, audit_rows ].to_s).not_to include(issued.token)
  end

  it "audita crear, rotar y revocar sin el token ni la huella" do
    first = issue
    second = rotate(first.key.id)
    revoke(second.key.id)

    expect(audit_rows.pluck("action")).to eq(%w[api_key.created api_key.rotated api_key.revoked])
    expect(audit_rows.to_s).to include(second.key.id)
    expect(audit_rows.to_s).not_to include(first.key.token_digest, second.key.token_digest, first.token, second.token)
  end

  it "rechaza la tercera clave activa" do
    2.times { issue }

    expect { issue }.to raise_error(Access::ApiKeys::Errors::LimitReached)
  end

  it "una revocada o apagada no cuenta para el tope" do
    revoked = issue
    revoke(revoked.key.id)
    inside { create(:api_key, expires_at: 1.second.ago) }

    expect { 2.times { issue } }.not_to raise_error
  end

  it "al rotar deja la anterior 7 días y crea otra con el mismo nombre y permisos" do
    old = issue(name: "Facturación", scopes: %w[read:appointments write:appointments])

    replacement = rotate(old.key.id)

    expect(inside { old.key.reload.expires_at }).to eq(7.days.from_now)
    expect(replacement.key).to have_attributes(name: "Facturación", scopes: %w[read:appointments write:appointments], expires_at: nil)
    expect(replacement.token).not_to eq(old.token)
  end

  it "no rota con dos claves activas ni una que ya está por apagarse" do
    first = issue
    issue
    expect { rotate(first.key.id) }.to raise_error(Access::ApiKeys::Errors::NotRotatable)

    inside { Access::ApiKey.where.not(id: first.key.id).update_all(revoked_at: Time.current) }
    inside { first.key.update!(expires_at: 1.day.from_now) }
    expect { rotate(first.key.id) }.to raise_error(Access::ApiKeys::Errors::NotRotatable)
  end

  it "revocar corta al instante y una segunda vez no la encuentra" do
    key = issue.key
    revoke(key.id)

    expect(inside { Access::ApiKey.active.count }).to eq(0)
    expect { revoke(key.id) }.to raise_error(ActiveRecord::RecordNotFound)
  end

  it "una organización no rota ni revoca la clave de otra" do
    foreign = create_in(create(:organization), :api_key)

    expect { revoke(foreign.id) }.to raise_error(ActiveRecord::RecordNotFound)
    expect { rotate(foreign.id) }.to raise_error(ActiveRecord::RecordNotFound)
  end

  it "sin 2FA no crea ni rota, pero sí revoca" do
    key = issue.key
    Identity::UserTotpCredential.where(user_id: owner.id).delete_all

    expect { issue }.to raise_error(Access::ApiKeys::Errors::TwoFactorRequired)
    expect { rotate(key.id) }.to raise_error(Access::ApiKeys::Errors::TwoFactorRequired)
    expect { revoke(key.id) }.not_to raise_error
  end
end
