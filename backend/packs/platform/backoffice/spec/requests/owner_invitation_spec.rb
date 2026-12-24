require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers -- the operator, the signup body and its parts.

# The owner of a new organization is invited, not created: the operator sees the state, resends or revokes.
RSpec.describe "Invitación al dueño desde el back-office" do
  include ActiveSupport::Testing::TimeHelpers

  let(:staff) { create(:platform_staff, :enrolled, full_name: "Ada Operadora") }
  let!(:csrf) { sign_in_staff(staff) }
  let(:signup) do
    {
      organization: { name: "Clínica Sonrisas" },
      company: { name: "Sonrisas", slug: "sonrisas", business_type: "dental", currency: "NIO" },
      branch: { name: "Central", time_zone: "America/Managua" },
      owner: { full_name: "Dueña Nueva", email: "duena@sonrisas.test" }
    }
  end

  def data = response.parsed_body["data"]

  def operator(verb, path, body = nil, params: {})
    host!(StaffAuthenticationHelpers::HOST)
    return get("/api/v1/platform/#{path}", params:) if verb == :get

    public_send(verb, "/api/v1/platform/#{path}", params: body, headers: staff_headers(csrf), as: :json)
  end

  def signed_up(body = signup)
    operator(:post, "organizations", body)
    expect(response).to have_http_status(:created)
    data.fetch("id")
  end

  def invitations_of(id)
    organization = Tenancy::Directory.organization!(id)
    with_tenant(organization) { Access::Invitation.order(:created_at).to_a }
  end

  it "crea la organización con su invitación de Dueño a 7 días, sin dueño todavía" do
    freeze_time do
      id = signed_up

      expect(data["owner"]).to be_nil
      expect(data["owner_invitation"]).to include("email" => "duena@sonrisas.test", "status" => "pending", "expires_at" => 7.days.from_now.iso8601)
      invitation = invitations_of(id).sole
      expect(invitation).to have_attributes(invited_by_type: "platform_staff", invited_by_id: staff.id, role_key: "org_owner")
    end
  end

  it "el detalle dice cuándo se envió la invitación, también tras reenviarla" do
    freeze_time do
      id = signed_up
      expect(data["owner_invitation"]["sent_at"]).to eq(Time.current.iso8601)

      travel 2.days
      operator(:post, "organizations/#{id}/owner_invitation/resend")

      expect(data["owner_invitation"]["sent_at"]).to eq(Time.current.iso8601)
    end
  end

  it "el detalle del dueño dice cuándo aceptó y si tiene la verificación en dos pasos", :aggregate_failures do
    id = signed_up
    organization = Tenancy::Directory.organization!(id)
    owner = create(:user)
    with_tenant(organization) do
      invitation = Access::Invitation.sole
      create(:membership, user_id: owner.id, role: invitation.role)
      invitation.update!(accepted_at: Time.zone.parse("2026-12-03 10:00"), accepted_user_id: owner.id)
    end

    operator(:get, "organizations/#{id}")

    expect(data["owner"]).to include("accepted_at" => Time.zone.parse("2026-12-03 10:00").iso8601, "two_factor_enabled" => false)
  end

  it "un dueño sin invitación aceptada no tiene fecha de aceptación" do
    id = signed_up(signup.except(:owner))
    organization = Tenancy::Directory.organization!(id)
    with_tenant(organization) { create(:membership, user_id: create(:user).id, role_key: "org_owner") }

    operator(:get, "organizations/#{id}")

    expect(data["owner"]).to include("accepted_at" => nil)
  end

  it "un correo inválido revierte toda el alta y señala el campo" do
    expect { operator(:post, "organizations", signup.deep_merge(owner: { email: "no-es-correo" })) }.not_to change { OwnerConnection.with { it.select_value("SELECT count(*) FROM organizations") } }

    expect(response).to have_http_status(:unprocessable_content)
    expect(response.parsed_body["errors"].pluck("field")).to include("email")
  end

  it "sin sección owner el alta sigue como antes" do
    signed_up(signup.except(:owner))

    expect(data["owner_invitation"]).to be_nil
  end

  it "reenvía con un token nuevo" do
    id = signed_up
    digest = invitations_of(id).sole.token_digest

    operator(:post, "organizations/#{id}/owner_invitation/resend")
    expect(response).to have_http_status(:ok)
    expect(invitations_of(id).sole.token_digest).not_to eq(digest)
  end

  it "revocar la cierra y ya no hay qué reenviar" do
    id = signed_up

    operator(:delete, "organizations/#{id}/owner_invitation")
    expect(invitations_of(id).sole.status).to eq("revoked")

    operator(:post, "organizations/#{id}/owner_invitation/resend")
    expect(response).to have_http_status(:not_found)
  end

  it "el listado muestra el estado y filtra las que siguen sin aceptar, vencidas incluidas" do
    pending = signed_up
    signed_up(signup.deep_merge(organization: { name: "Otra" }, company: { slug: "otra" }).except(:owner))
    revoked = signed_up(signup.deep_merge(organization: { name: "Tercera" }, company: { slug: "tercera" }))
    operator(:delete, "organizations/#{revoked}/owner_invitation")

    travel(8.days) do
      sign_in_staff(staff)
      operator(:get, "organizations", params: { owner_invitation: "unaccepted" })

      expect(data.map { it["id"] }).to eq([ pending ])
      expect(data.sole.dig("owner_invitation", "status")).to eq("expired")
    end
  end

  it "rechaza un filtro desconocido" do
    operator(:get, "organizations", params: { owner_invitation: "todas" })

    expect(response).to have_http_status(:bad_request)
  end

  it "desde la consola invita a un dueño a una organización sin dueño ni invitación, y no dos veces" do
    id = signed_up(signup.except(:owner))
    organization = Tenancy::Directory.organization!(id)

    Access::OwnerInvitations.invite(organization:, email: "duena@sonrisas.test", full_name: "Dueña", operator_id: staff.id)

    expect(invitations_of(id).map(&:role_key)).to eq([ "org_owner" ])
    expect { Access::OwnerInvitations.invite(organization:, email: "otra@sonrisas.test", full_name: "Otra", operator_id: staff.id) }
      .to raise_error(Access::Invitations::Errors::AlreadyPending)
  end

  it "audita alta, reenvío, revocación e invitación por consola con el operador como actor" do
    id = signed_up
    operator(:post, "organizations/#{id}/owner_invitation/resend")
    operator(:delete, "organizations/#{id}/owner_invitation")
    organization = Tenancy::Directory.organization!(id)
    Access::OwnerInvitations.invite(organization:, email: "otra@sonrisas.test", full_name: "Otra", operator_id: staff.id)

    events = with_tenant(organization) do
      ApplicationRecord.connection.select_rows("SELECT action, actor_type, actor_id FROM audit_events WHERE action LIKE '%invit%' ORDER BY created_at, id")
    end

    expect(events).to eq([ "membership.invited", "invitation.resent", "invitation.revoked", "membership.invited" ].map { [ _1, "platform_staff", staff.id ] })
  end

  it "una sección owner que no es un objeto responde 400 y no crea nada", :aggregate_failures do
    [ "x", [], nil ].each do |owner|
      operator(:post, "organizations", signup.merge(owner:))
      expect(response).to have_http_status(:bad_request)
    end
    expect(OwnerConnection.with { it.select_value("SELECT count(*) FROM organizations") }).to eq(0)
  end
end
