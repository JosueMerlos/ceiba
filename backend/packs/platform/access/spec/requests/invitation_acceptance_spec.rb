require "rails_helper"

RSpec.describe "Aceptar una invitación" do
  include ActiveSupport::Testing::TimeHelpers

  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:owner) { user_with_role("org_owner", world) }
  let(:password) { "contraseña-muy-segura" }
  let(:new_account) { { full_name: "Persona Nueva", password:, privacy_accepted: true } }

  def reception_invitation(email: "nueva@ceiba.test", by: owner)
    invite!(organization:, by:, email:, branch_id: world.branch_a1.id)
  end

  def owner_invitation(email: "duena@ceiba.test")
    invite!(organization:, by: Access::Invitations::Inviter.staff(SecureRandom.uuid_v7), email:, role_key: "org_owner")
  end

  def show(token) = get("/api/v1/invitations/#{token}")

  def accept(token, body = new_account, headers: {}) = post("/api/v1/invitations/#{token}/accept", params: body, headers:, as: :json)

  def error_code = response.parsed_body["code"]

  def memberships_of(user_id) = with_tenant(organization) { Access::Membership.where(user_id:).includes(:role).map { it.role.key } }

  def user_by(email) = Identity::User.find_by(email:)

  def audit_actors = with_tenant(organization) { Audit::Event.where(action: %w[membership.granted invitation.accepted]).pluck(:action, :actor_type, :actor_id) }

  describe "contraseña conocida por filtraciones" do
    let(:password) { "password123456" }

    before do
      sha1 = Digest::SHA1.hexdigest(password).upcase
      stub_request(:get, "https://api.pwnedpasswords.com/range/#{sha1[0, 5]}").to_return(body: "#{sha1[5..]}:42\r\n")
    end

    it "responde 422 en el campo de la contraseña y no crea la cuenta", :aggregate_failures do
      _invitation, token = reception_invitation

      accept(token)

      expect(response).to have_http_status(:unprocessable_content)
      expect(error_code).to eq("auth.password_breached")
      expect(response.parsed_body["errors"]).to contain_exactly(include("field" => "password"))
      expect(user_by("nueva@ceiba.test")).to be_nil
    end

    it "un enlace inventado responde 404 sin consultar a nadie", :aggregate_failures do
      accept("#{organization.id}.inventado")

      expect(response).to have_http_status(:not_found)
      expect(a_request(:get, /pwnedpasswords/)).not_to have_been_made
    end

    it "consulta antes de bloquear la invitación" do
      _invitation, token = reception_invitation
      locks_at_lookup = nil
      locked = false
      allow(Tenancy::LockOrganization).to receive(:call).and_wrap_original { |original, *args| locked = true; original.call(*args) }
      WebMock.after_request { locks_at_lookup = locked }

      accept(token)

      expect(locks_at_lookup).to be(false)
    ensure
      WebMock::CallbackRegistry.reset
    end
  end

  describe "consultar el enlace" do
    it "dice la organización, el rol, el destino, quién invita y si el correo ya tiene cuenta" do
      _invitation, token = reception_invitation

      show(token)

      expect(response).to have_http_status(:ok)
      expect(response.headers["Cache-Control"]).to include("no-store")
      expect(response.parsed_body["data"]).to include(
        "organization_name" => organization.name, "role_key" => "receptionist", "branch_name" => world.branch_a1.name,
        "invited_by" => owner.full_name, "email" => "nueva@ceiba.test", "full_name" => "Persona Nueva", "account_exists" => false
      )
    end

    it "no nombra al operador de la plataforma" do
      _invitation, token = owner_invitation

      show(token)

      expect(response.parsed_body.dig("data", "invited_by")).to eq("El equipo de Ceiba")
    end

    it "responde igual, 404, a un token inventado, a una organización inventada, a uno rotado y a uno mal formado" do
      invitation, token = reception_invitation
      with_tenant(organization) { invitation.update_columns(token_digest: Access::Invitation.digest("otro")) }

      bodies = [ token, "#{organization.id}.inventado", "#{SecureRandom.uuid_v7}.inventado", "sin-punto" ].map do |candidate|
        show(candidate)
        expect(response).to have_http_status(:not_found)
        response.parsed_body.except("instance", "request_id")
      end

      expect(bodies.uniq).to contain_exactly(include("code" => "invitation.not_found"))
    end

    { "vencida" => [ "invitation.expired", ->(invitation) { invitation.update_columns(expires_at: 1.second.ago) } ],
      "revocada" => [ "invitation.revoked", ->(invitation) { invitation.update_columns(revoked_at: Time.current) } ],
      "aceptada" => [ "invitation.accepted", ->(invitation) { invitation.update_columns(accepted_at: Time.current) } ] }.each do |name, (code, change)|
      it "responde 410 #{code} si está #{name}, al consultar y al aceptar" do
        invitation, token = reception_invitation
        with_tenant(organization) { change.call(invitation) }

        show(token)
        expect([ response.status, error_code ]).to eq([ 410, code ])
        accept(token)
        expect([ response.status, error_code ]).to eq([ 410, code ])
        expect(user_by("nueva@ceiba.test")).to be_nil
      end
    end

    it "a los 8 días dice que venció y tras reenviar solo sirve el enlace nuevo" do
      invitation, token = reception_invitation

      travel(8.days) do
        show(token)
        expect(error_code).to eq("invitation.expired")

        with_tenant(organization) { Access::Invitations::Resend.call(inviter: Access::Invitations::Inviter.user(owner.id), invitation_id: invitation.id) }
        show(token)
        expect([ response.status, error_code ]).to eq([ 404, "invitation.not_found" ])
      end
    end
  end

  describe "con una cuenta nueva" do
    it "crea la cuenta, da el rol, abre la sesión y deja constancia del aviso y del actor" do
      invitation, token = reception_invitation

      accept(token)

      expect(response).to have_http_status(:ok)
      user = user_by("nueva@ceiba.test")
      expect(response.parsed_body["data"]).to include("status" => "accepted", "organization_id" => organization.id)
      expect(memberships_of(user.id)).to eq([ "receptionist" ])
      expect(invitation_record(organization, invitation.id)).to have_attributes(
        status: "accepted", accepted_user_id: user.id, privacy_notice_version: "draft-1", privacy_accepted_at: be_present
      )
      expect(audit_actors).to all(satisfy { |_action, type, id| type == "user" && id == user.id })
      expect(audit_actors.map(&:first)).to contain_exactly("membership.granted", "invitation.accepted")

      get "/api/v1/auth/session"
      expect(response).to have_http_status(:ok)
    end

    { "una contraseña corta" => { password: "corta" }, "sin aceptar el aviso" => { privacy_accepted: false },
      "sin nombre" => { full_name: "" } }.each do |name, change|
      it "con #{name} responde 422 y no crea nada" do
        invitation, token = reception_invitation

        accept(token, new_account.merge(change))

        expect(response).to have_http_status(:unprocessable_content)
        expect(user_by("nueva@ceiba.test")).to be_nil
        expect(invitation_record(organization, invitation.id).status).to eq("pending")
      end
    end

    it "una vez aceptada, el mismo enlace responde 410" do
      _invitation, token = reception_invitation
      accept(token)
      reset!

      accept(token)

      expect([ response.status, error_code ]).to eq([ 410, "invitation.accepted" ])
    end
  end

  describe "con una cuenta que ya existe" do
    let!(:account) { create(:user, email: "nueva@ceiba.test", password:) }

    it "sin sesión pide ingresar y no entrega una sesión" do
      _invitation, token = reception_invitation

      accept(token)

      expect([ response.status, error_code ]).to eq([ 409, "invitation.account_exists" ])
      expect(cookies[Api::SessionCookie.name]).to be_blank
      show(token)
      expect(response.parsed_body.dig("data", "account_exists")).to be(true)
    end

    it "con su sesión suma el rol sin crear otra cuenta ni cambiar la contraseña" do
      _invitation, token = reception_invitation
      signed_in = sign_in(account, password:)
      digest = account.reload.password_digest

      expect { accept(token, {}, headers: signed_in.csrf_headers) }.not_to change(Identity::User, :count)

      expect(response).to have_http_status(:ok)
      expect(memberships_of(account.id)).to eq([ "receptionist" ])
      expect(account.reload.password_digest).to eq(digest)
    end

    it "con su sesión pero sin token CSRF responde 403 y no da nada" do
      _invitation, token = reception_invitation
      sign_in(account, password:)

      accept(token, {})

      expect([ response.status, error_code ]).to eq([ 403, "auth.csrf_invalid" ])
      expect(memberships_of(account.id)).to be_empty
    end

    it "con la sesión de otro correo responde 409" do
      _invitation, token = reception_invitation
      other = sign_in

      accept(token, {}, headers: other.csrf_headers)

      expect([ response.status, error_code ]).to eq([ 409, "invitation.email_mismatch" ])
    end
  end

  describe "la invitación a un rol que exige segundo factor" do
    def admin_invitation = invite!(organization:, by: owner, email: "admin@ceiba.test", role_key: "org_admin")

    def step(token, path, headers, params = {}) = post("/api/v1/invitations/#{token}/#{path}", params:, headers:, as: :json)

    def start_as_admin(token)
      accept(token)
      expect(response.parsed_body.dig("data", "status")).to eq("totp_required")
      { "X-CSRF-Token" => response.parsed_body.dig("data", "csrf_token") }
    end

    it "no da el rol hasta que el segundo factor queda activo", :aggregate_failures do
      invitation, token = admin_invitation
      headers = start_as_admin(token)
      user = user_by("admin@ceiba.test")
      expect(memberships_of(user.id)).to be_empty
      expect(invitation_record(organization, invitation.id).status).to eq("pending")

      step(token, "accept/totp", headers)
      secret = response.parsed_body.dig("data", "secret_key")
      step(token, "accept/totp/confirmation", headers, { totp_code: ROTP::TOTP.new(secret).now })

      expect(memberships_of(user.id)).to eq([ "org_admin" ])
      expect(invitation_record(organization, invitation.id).status).to eq("accepted")
    end

    it "una cuenta que ya lo tiene puede confirmar con un código de respaldo" do
      account = create(:user, email: "admin@ceiba.test", password:)
      enrollment = Identity::UserTwoFactor.start(user_id: account.id, account: account.email)
      Identity::UserTwoFactor.confirm(user_id: account.id, code: ROTP::TOTP.new(enrollment.secret_key).now)
      _invitation, token = admin_invitation
      headers = sign_in(account, password:).csrf_headers
      accept(token, {}, headers:)

      step(token, "accept/totp/confirmation", headers, { totp_code: enrollment.backup_codes.first })

      expect(memberships_of(account.id)).to eq([ "org_admin" ])
    end

    it "recepción entra directo, como siempre" do
      _invitation, token = reception_invitation

      accept(token)

      expect(response.parsed_body.dig("data", "status")).to eq("accepted")
    end
  end

  describe "la invitación a Dueño" do
    def totp_step(token, headers) = post("/api/v1/invitations/#{token}/accept/totp", headers:, as: :json)

    def confirm(token, code, headers) = post("/api/v1/invitations/#{token}/accept/totp/confirmation", params: { totp_code: code }, headers:, as: :json)

    def start_as_owner(token)
      accept(token)
      expect(response.parsed_body.dig("data", "status")).to eq("totp_required")
      { "X-CSRF-Token" => response.parsed_body.dig("data", "csrf_token") }
    end

    it "queda pendiente hasta activar el 2FA y entonces es el único dueño" do
      invitation, token = owner_invitation
      headers = start_as_owner(token)
      user = user_by("duena@ceiba.test")
      expect(memberships_of(user.id)).to be_empty
      expect(invitation_record(organization, invitation.id).status).to eq("pending")

      totp_step(token, headers)
      secret = response.parsed_body.dig("data", "secret_key")

      confirm(token, "000000", headers)
      expect([ response.status, error_code ]).to eq([ 422, "auth.totp_invalid" ])
      expect(memberships_of(user.id)).to be_empty

      confirm(token, ROTP::TOTP.new(secret).now, headers)
      expect(response.parsed_body.dig("data", "status")).to eq("accepted")
      expect(memberships_of(user.id)).to eq([ "org_owner" ])
      expect(Identity::UserTwoFactor.enabled?(user.id)).to be(true)
      expect(invitation_record(organization, invitation.id).status).to eq("accepted")
    end

    it "entrega el secreto y los ocho códigos de respaldo sin guardarse en caché" do
      _invitation, token = owner_invitation
      headers = start_as_owner(token)

      totp_step(token, headers)

      expect(response.parsed_body.dig("data", "backup_codes").size).to eq(8)
      expect(response.headers["Cache-Control"]).to include("no-store")
    end

    it "con un 2FA ya activo solo confirma un código" do
      account = create(:user, email: "duena@ceiba.test", password:)
      secret = Identity::UserTwoFactor.start(user_id: account.id, account: account.email).secret_key
      Identity::UserTwoFactor.confirm(user_id: account.id, code: ROTP::TOTP.new(secret).at(Time.current - 30))
      _invitation, token = owner_invitation
      headers = sign_in(account, password:).csrf_headers
      accept(token, {}, headers:)

      totp_step(token, headers)
      expect(response.parsed_body["data"]).to include("enabled" => true)
      expect(response.parsed_body["data"]).not_to have_key("secret_key")

      confirm(token, ROTP::TOTP.new(secret).now, headers)
      expect(memberships_of(account.id)).to eq([ "org_owner" ])
    end

    it "si la organización ya tiene dueño responde 409 antes de crear la cuenta" do
      user_with_role("org_owner", world)
      _invitation, token = owner_invitation

      accept(token)

      expect([ response.status, error_code ]).to eq([ 409, "invitation.owner_exists" ])
      expect(user_by("duena@ceiba.test")).to be_nil
    end

    it "sin sesión no inicia la activación" do
      _invitation, token = owner_invitation

      totp_step(token, {})

      expect(response).to have_http_status(:unauthorized)
    end

    it "una invitación que no es de Dueño no activa 2FA" do
      _invitation, token = reception_invitation
      account = create(:user, email: "nueva@ceiba.test", password:)

      totp_step(token, sign_in(account, password:).csrf_headers)

      expect([ response.status, error_code ]).to eq([ 404, "invitation.not_found" ])
    end
  end

  describe "autoridad de quien invitó" do
    let(:manager) { user_with_role("branch_manager", world, branch: world.branch_a1) }

    it "si fue quitado, responde como revocada y no crea nada" do
      _invitation, token = reception_invitation(by: manager)
      with_tenant(organization) { Access::Membership.where(user_id: manager.id).delete_all }

      show(token)
      expect([ response.status, error_code ]).to eq([ 410, "invitation.revoked" ])
      accept(token)
      expect([ response.status, error_code ]).to eq([ 410, "invitation.revoked" ])
      expect(user_by("nueva@ceiba.test")).to be_nil
    end

    it "si fue degradado, responde como revocada" do
      _invitation, token = reception_invitation(by: manager)
      with_tenant(organization) { Access::Membership.find_by!(user_id: manager.id).update!(role: Access::Role.find_by!(key: "receptionist")) }

      accept(token)

      expect([ response.status, error_code ]).to eq([ 410, "invitation.revoked" ])
    end

    it "si conserva su autoridad, se acepta" do
      _invitation, token = reception_invitation(by: manager)

      accept(token)

      expect(response).to have_http_status(:ok)
    end
  end

  it "en una organización suspendida responde 403" do
    _invitation, token = reception_invitation
    Tenancy::ChangeOrganizationStatus.suspend(organization_id: organization.id, reason: "prueba")

    accept(token)

    expect([ response.status, error_code ]).to eq([ 403, "access.organization_suspended" ])
  end

  it "no se alcanza en modo soporte" do
    _invitation, token = reception_invitation

    get "/api/v1/invitations/#{token}", headers: { Api::SupportMode::HEADER => "1" }

    expect([ response.status, error_code ]).to eq([ 403, "access.forbidden" ])
  end

  it "los dos pasos del 2FA sin X-CSRF-Token responden 403 y no cambian nada", :aggregate_failures do
    _invitation, token = invite!(organization: world.organization, by: Access::Invitations::Inviter.staff(create(:platform_staff).id), role_key: "org_owner")
    post "/api/v1/invitations/#{token}/accept", params: { full_name: "Dueña", password: "una clave bien larga", privacy_accepted: true }, as: :json

    [ "accept/totp", "accept/totp/confirmation" ].each do |step|
      post "/api/v1/invitations/#{token}/#{step}", params: { totp_code: "000000" }, as: :json
      expect([ response.status, response.parsed_body["code"] ]).to eq([ 403, "auth.csrf_invalid" ])
    end
    expect(OwnerConnection.with { it.select_value("SELECT count(*) FROM user_totp_credentials JOIN users ON users.id = user_id WHERE full_name = 'Dueña'") }).to eq(0)
  end
end
