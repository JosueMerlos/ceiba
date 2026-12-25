require "rails_helper"

RSpec.describe "Equipo y sus accesos" do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:owner) { user_with_role("org_owner", world) }
  let(:base) { "/api/v1/organizations/#{organization.id}" }

  def as(user) = sign_in(user).csrf_headers

  def data = response.parsed_body["data"]

  def outcome = [ response.status, response.parsed_body&.dig("code") ]

  def memberships_of(user) = with_tenant(organization) { Access::Membership.where(user_id: user.id).includes(:role).to_a }

  def roles_of(user) = memberships_of(user).map { _1.role.key }.sort

  describe "GET members" do
    let!(:manager_a1) { user_with_role("branch_manager", world, branch: world.branch_a1) }
    let!(:receptionist_a2) { user_with_role("receptionist", world, branch: world.branch_a2) }

    def list(user) = get("#{base}/members", headers: as(user))

    def listed = data["members"].pluck("user_id")

    it "quien manda en la organización ve a todos, con 2FA, pendientes y lo que puede dar", :aggregate_failures do
      owner
      invite!(organization:, by: owner, branch_id: world.branch_a1.id)

      list(owner)

      expect(listed).to contain_exactly(owner.id, manager_a1.id, receptionist_a2.id)
      expect(data["members"].find { _1["user_id"] == manager_a1.id }).to include("email" => manager_a1.email, "two_factor_enabled" => false)
      expect(data["invitations"].pluck("email")).to eq([ "nueva@ceiba.test" ])
      expect(data["grantable"].find { _1["company_id"].nil? }["role_keys"]).to eq([ "org_admin" ])
    end

    it "el gerente de una sucursal no recibe a nadie de otra, ni los accesos ajenos de una persona compartida", :aggregate_failures do
      user_with_role("receptionist", world, branch: world.branch_a1, user: receptionist_a2)

      list(manager_a1)

      expect(listed).to contain_exactly(manager_a1.id, receptionist_a2.id)
      shared = data["members"].find { _1["user_id"] == receptionist_a2.id }
      expect(shared["memberships"].pluck("branch_id")).to eq([ world.branch_a1.id ])
      expect(data["grantable"].pluck("branch_id")).to eq([ world.branch_a1.id ])
    end

    it "dice a quién se le exige el 2FA según sus roles en esta organización", :aggregate_failures do
      owner
      elsewhere = build_access_world
      user_with_role("org_owner", elsewhere, user: receptionist_a2)

      list(owner)

      required = data["members"].to_h { [ _1["user_id"], _1["two_factor_required"] ] }
      expect(required).to include(owner.id => true, manager_a1.id => false, receptionist_a2.id => false)
    end

    it "marca cada acceso según se pueda administrar" do
      list(manager_a1)

      expect(data["members"].flat_map { _1["memberships"] }.to_h { [ _1["role_key"], _1["manageable"] ] })
        .to eq("branch_manager" => false)
    end

    it "recepción recibe 403" do
      list(receptionist_a2)

      expect(outcome).to eq([ 403, "access.forbidden" ])
    end

    it "hace las mismas consultas con pocas personas que con muchas" do
      headers = as(owner)
      count = lambda do
        queries = 0
        counter = ->(*, payload) { queries += 1 unless payload[:name].in?(%w[SCHEMA TRANSACTION]) || payload[:cached] }
        ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { get "#{base}/members", headers: }
        queries
      end
      count.call # the first request of the day also records that the person used the panel
      few = count.call
      10.times { user_with_role("receptionist", world, branch: world.branch_a1) }

      expect(count.call).to eq(few)
    end

    it "una invitación cuyo remitente ya no puede darla sale sin efecto" do
      sender = user_with_role("org_admin", world)
      invite!(organization:, by: sender, branch_id: world.branch_a1.id)
      with_tenant(organization) { Access::Membership.where(user_id: sender.id).destroy_all }

      list(owner)

      expect(data["invitations"].sole["status"]).to eq("lapsed")
    end

    it "en soporte los correos salen enmascarados y no se ofrece nada" do
      operator = create(:platform_staff, :enrolled)
      staff = enter_support(self, sign_in_staff(operator), organization.id)
      owner
      invite!(organization:, by: owner, branch_id: world.branch_a1.id)

      staff.browser.get "#{base}/members", headers: staff.headers

      body = staff.browser.response.parsed_body["data"]
      expect(staff.browser.response.body).not_to include(manager_a1.email, "nueva@ceiba.test")
      expect(body["grantable"]).to eq([])
      expect(body["members"].flat_map { _1["memberships"] }.pluck("manageable").uniq).to eq([ false ])
    end
  end

  describe "cambiar y quitar un acceso" do
    let(:person) { user_with_role("receptionist", world, branch: world.branch_a1) }
    let(:membership) { memberships_of(person).sole }

    def path(record = membership) = "#{base}/memberships/#{record.id}"

    def change(headers, record = membership, **attributes) = patch(path(record), params: attributes, headers:, as: :json)

    it "cambia el rol en el sitio y lo audita", :aggregate_failures do
      change(as(owner), role_key: "professional", branch_id: world.branch_a1.id)

      expect(response).to have_http_status(:ok)
      expect(memberships_of(person).map(&:id)).to eq([ membership.id ])
      expect(roles_of(person)).to eq([ "professional" ])
      expect(with_tenant(organization) { ApplicationRecord.connection.select_values("SELECT action FROM audit_events") }).to include("membership.changed")
    end

    it "quita un acceso y conserva los demás" do
      user_with_role("professional", world, branch: world.branch_a2, user: person)
      first = memberships_of(person).find { _1.role.key == "receptionist" }

      delete path(first), headers: as(owner), as: :json

      expect([ response.status, roles_of(person) ]).to eq([ 204, [ "professional" ] ])
    end

    it "el dueño no se cambia ni se quita, lo pida quien lo pida", :aggregate_failures do
      record = memberships_of(owner).sole

      [ owner, user_with_role("org_admin", world) ].each do |actor|
        headers = as(actor)
        change(headers, record, role_key: "org_admin")
        expect(outcome).to eq([ 422, "membership.owner_locked" ])
        delete path(record), headers:, as: :json
        expect(outcome).to eq([ 422, "membership.owner_locked" ])
      end
    end

    it "no se toca a un par ni se asciende por encima de lo que se puede dar", :aggregate_failures do
      admin = user_with_role("org_admin", world)
      peer = memberships_of(user_with_role("org_admin", world)).sole
      headers = as(admin)

      delete path(peer), headers:, as: :json
      expect(response).to have_http_status(:forbidden)
      change(headers, role_key: "org_admin")
      expect(response).to have_http_status(:forbidden)
    end

    it "fuera de su vista responde 404" do
      delete path, headers: as(user_with_role("branch_manager", world, branch: world.branch_a2)), as: :json

      expect(response).to have_http_status(:not_found)
    end

    it "un rol que ya tiene responde 409" do
      user_with_role("professional", world, branch: world.branch_a1, user: person)
      record = memberships_of(person).find { _1.role.key == "receptionist" }

      change(as(owner), record, role_key: "professional", branch_id: world.branch_a1.id)

      expect(outcome).to eq([ 409, "membership.exists" ])
    end

    it "no se alcanza en soporte" do
      operator = create(:platform_staff, :enrolled)
      staff = enter_support(self, sign_in_staff(operator), organization.id)

      staff.browser.delete path, headers: staff.headers.merge("X-CSRF-Token" => "x")

      expect(staff.browser.response).to have_http_status(:unauthorized)
    end
  end

  describe "transferir la propiedad" do
    let(:admin) { user_with_role("org_admin", world) }
    let!(:secret) { enable_two_factor(owner) }

    def transfer(headers, recipient: admin, organization_name: organization.name, totp_code: ROTP::TOTP.new(secret).now)
      post "#{base}/ownership_transfer", params: { user_id: recipient.id, organization_name:, totp_code: }, headers:, as: :json
    end

    it "deja un solo dueño, al anterior como administrador y lo audita", :aggregate_failures do
      user_with_role("receptionist", world, branch: world.branch_a1, user: admin)

      transfer(as(owner))

      expect(response).to have_http_status(:ok)
      expect(roles_of(admin)).to eq(%w[org_owner receptionist])
      expect(roles_of(owner)).to eq(%w[org_admin])
      expect(with_tenant(organization) { ApplicationRecord.connection.select_values("SELECT action FROM audit_events") }).to include("ownership.transferred")
    end

    it "audita cada acceso que da y que quita" do
      user_with_role("receptionist", world, branch: world.branch_a1, user: admin)

      transfer(as(owner))

      actions = with_tenant(organization) { ApplicationRecord.connection.select_values("SELECT action FROM audit_events") }
      expect(actions).to include("membership.granted", "membership.changed", "membership.revoked")
    end

    it "no duplica el acceso de quien ya era administrador y entrega" do
      user_with_role("org_admin", world, user: owner)

      transfer(as(owner))

      expect(roles_of(owner)).to eq(%w[org_admin])
    end

    it "cada dato erróneo responde 422 y deja todo igual", :aggregate_failures do
      headers = as(owner)
      outcomes = {
        "ownership.name_mismatch" => { organization_name: "Otra" },
        "auth.totp_invalid" => { totp_code: "000000" },
        "ownership.recipient_invalid" => { recipient: create(:user) }
      }

      outcomes.each do |code, attributes|
        transfer(headers, **attributes)
        expect(outcome).to eq([ 422, code ])
      end
      expect(roles_of(owner)).to eq(%w[org_owner])
    end

    it "sin 2FA responde 422" do
      other = build_access_world
      actor = user_with_role("org_owner", other)
      headers = as(actor)
      ApplicationRecord.connection.delete(ApplicationRecord.sanitize_sql([ "DELETE FROM user_totp_credentials WHERE user_id = ?", actor.id ]))

      post "/api/v1/organizations/#{other.organization.id}/ownership_transfer",
           params: { user_id: actor.id, organization_name: other.organization.name, totp_code: "1" }, headers:, as: :json

      expect(outcome).to eq([ 422, "auth.totp_not_enrolled" ])
    end

    it "solo el dueño puede" do
      transfer(as(admin))

      expect(outcome).to eq([ 403, "access.forbidden" ])
    end
  end
end
