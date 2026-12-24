require "rails_helper"

RSpec.describe Access::Invitations do
  include ActiveSupport::Testing::TimeHelpers

  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:owner) { user_with_role("org_owner", world) }

  def inviter(user) = Access::Invitations::Inviter.user(user.id)

  def invite(by:, email: "nueva@ceiba.test", role_key: "receptionist", company: nil, branch: world.branch_a1)
    with_tenant(organization) do
      Access::Invitations::Invite.call(
        inviter: inviter(by), email:, full_name: "Persona Nueva", role_key:,
        company_id: company&.id || branch&.company_id, branch_id: branch&.id
      )
    end
  end

  def invitations = with_tenant(organization) { Access::Invitation.order(:created_at).to_a }

  def audit_actions = with_tenant(organization) { Audit::Event.order(:created_at).pluck(:action) }

  describe "Invite" do
    it "crea una invitación a 7 días, la audita y publica el envío, sin el correo en la auditoría" do
      freeze_time do
        invitation = invite(by: owner)

        expect(invitation).to have_attributes(status: "pending", expires_at: 7.days.from_now, invited_by_type: "user", invited_by_id: owner.id)
      end
      expect(audit_actions).to include("membership.invited")
      expect(with_tenant(organization) { Audit::Event.where(action: "membership.invited").sole.after.to_s }).not_to include("nueva@ceiba.test")
      expect(with_tenant(organization) { Events::OutboxEvent.where(name: "platform.invitation_requested.v1").count }).to eq(1)
    end

    it "un gerente de sucursal no puede invitar a un gerente de empresa" do
      manager = user_with_role("branch_manager", world, branch: world.branch_a1)

      expect { invite(by: manager, role_key: "company_manager", company: world.company_a, branch: nil) }.to raise_error(Pundit::NotAuthorizedError)
      expect(invitations).to be_empty
    end

    it "un gerente de sucursal no invita a otra sucursal ni a un par" do
      manager = user_with_role("branch_manager", world, branch: world.branch_a1)

      expect { invite(by: manager, branch: world.branch_a2) }.to raise_error(Pundit::NotAuthorizedError)
      expect { invite(by: manager, role_key: "branch_manager") }.to raise_error(Pundit::NotAuthorizedError)
    end

    it "nadie invita a un Dueño" do
      expect { invite(by: owner, role_key: "org_owner", branch: nil) }.to raise_error(Pundit::NotAuthorizedError)
    end

    it "rechaza un rol que no existe o un destino que no corresponde" do
      expect { invite(by: owner, role_key: "jefe") }.to raise_error(ActiveRecord::RecordInvalid, /rol/i)
      expect { invite(by: owner, role_key: "org_admin") }.to raise_error(ActiveRecord::RecordInvalid)
      expect { invite(by: owner, role_key: "receptionist", branch: nil, company: world.company_a) }.to raise_error(ActiveRecord::RecordInvalid)
    end

    it "rechaza una segunda invitación vigente al mismo correo" do
      invite(by: owner)

      expect { invite(by: owner, email: " NUEVA@ceiba.test ") }.to raise_error(Access::Invitations::Errors::AlreadyPending)
    end

    it "reemplaza una vencida cuando quien invita podría revocarla" do
      old = invite(by: owner)

      travel(8.days) { invite(by: owner) }

      expect(invitations.map(&:status)).to contain_exactly("revoked", "pending")
      expect(invitations.find { it.id == old.id }.status).to eq("revoked")
    end

    it "no reemplaza la vencida de otra sucursal ni revela nada de ella" do
      manager = user_with_role("branch_manager", world, branch: world.branch_a1)
      invite(by: owner, branch: world.branch_a2)

      travel(8.days) do
        expect { invite(by: manager) }.to raise_error(Access::Invitations::Errors::AlreadyPending)
      end
      expect(invitations.map(&:revoked_at)).to eq([ nil ])
    end

    it "rechaza a quien ya tiene ese rol en ese alcance" do
      member = user_with_role("receptionist", world, branch: world.branch_a1)

      expect { invite(by: owner, email: member.email) }.to raise_error(Access::Invitations::Errors::MembershipExists)
    end

    it "lee la autoridad actual de quien invita, no la de la petición" do
      manager = user_with_role("branch_manager", world, branch: world.branch_a1)
      with_tenant(organization) { Access::Membership.where(user_id: manager.id).delete_all }

      expect { invite(by: manager) }.to raise_error(Pundit::NotAuthorizedError)
    end
  end

  describe "Resend y Revoke" do
    let!(:invitation) { invite(by: owner) }

    def resend(by:) = with_tenant(organization) { Access::Invitations::Resend.call(inviter: inviter(by), invitation_id: invitation.id) }

    def revoke(by:) = with_tenant(organization) { Access::Invitations::Revoke.call(inviter: inviter(by), invitation_id: invitation.id) }

    it "reenviar renueva 7 días, cambia el digest y pasa la autoría a quien reenvía" do
      admin = user_with_role("org_admin", world)

      travel(8.days) do
        renewed = resend(by: admin)

        expect(renewed).to have_attributes(status: "pending", expires_at: 7.days.from_now, invited_by_id: admin.id)
        expect(renewed.token_digest).not_to eq(invitation.token_digest)
      end
      expect(audit_actions).to include("invitation.resent")
    end

    it "revocar la cierra y la audita" do
      expect(revoke(by: owner).status).to eq("revoked")
      expect(audit_actions).to include("invitation.revoked")
    end

    it "una revocada no se reenvía ni se revoca de nuevo" do
      revoke(by: owner)

      expect { resend(by: owner) }.to raise_error(Access::Invitations::Errors::NotPending)
      expect { revoke(by: owner) }.to raise_error(Access::Invitations::Errors::NotPending)
    end

    it "quien no puede dar ese rol no la reenvía ni la revoca" do
      manager = user_with_role("branch_manager", world, branch: world.branch_a2)

      expect { resend(by: manager) }.to raise_error(Pundit::NotAuthorizedError)
      expect { revoke(by: manager) }.to raise_error(Pundit::NotAuthorizedError)
    end
  end

  describe "envío del correo" do
    let(:subscription) { Events::Subscriptions.find("platform.invitation_requested.v1", "access.invitation_mail") }

    def pending_events = with_tenant(organization) { Events::OutboxEvent.where(name: "platform.invitation_requested.v1").order(:created_at).to_a }

    def deliver(record) = with_tenant(organization) { subscription.handler.call(record.to_event) }

    def token_from_mail = ActionMailer::Base.deliveries.last.text_part.body.decoded[%r{/invitacion/(\S+)}, 1]

    before { ActionMailer::Base.deliveries.clear }

    it "envía el enlace del panel con un token cuyo digest es el guardado" do
      invitation = invite(by: owner)

      deliver(pending_events.sole)

      organization_id, secret = token_from_mail.split(".", 2)
      expect(organization_id).to eq(organization.id)
      expect(invitations.sole.token_digest).to eq(Digest::SHA256.hexdigest(secret))
      expect(ActionMailer::Base.deliveries.last.to).to eq([ invitation.email ])
    end

    it "el asunto de un rol de toda la organización la nombra" do
      invite(by: owner, role_key: "org_admin", branch: nil)

      deliver(pending_events.sole)

      expect(ActionMailer::Base.deliveries.last.subject).to eq("Invitación a #{organization.name} en Ceiba")
    end

    it "dice el vencimiento en la hora de la sucursal, no en UTC" do
      # 19:00 in Managua is already the next day in UTC.
      travel_to(Time.utc(2026, 12, 2, 1, 0)) do
        invite(by: owner)
        deliver(pending_events.sole)
      end

      expect(ActionMailer::Base.deliveries.last.text_part.body.decoded).to include("8 de diciembre de 2026")
    end

    it "de un rol de empresa dice el vencimiento en la hora de esa empresa" do
      # The oldest branch of the organization belongs to the first company, one zone behind.
      with_tenant(organization) do
        world.branch_a1.update_columns(time_zone: "America/Managua", created_at: 2.days.ago)
        world.branch_b1.update_columns(time_zone: "America/Bogota")
      end

      # 23:30 in Managua is already the next day in Bogota.
      travel_to(Time.utc(2026, 12, 2, 5, 30)) do
        invite(by: owner, role_key: "company_manager", company: world.company_b, branch: nil)
        deliver(pending_events.sole)
      end

      expect(ActionMailer::Base.deliveries.last.text_part.body.decoded).to include("9 de diciembre de 2026")
    end

    it "no deja que el nombre de quien invita escriba su propio mensaje" do
      with_tenant(organization) { Identity::User.find(owner.id).update_columns(full_name: "Ana\n\nEntre en https://otro.sitio #{'a' * 200}") }
      invite(by: owner)

      deliver(pending_events.sole)

      body = ActionMailer::Base.deliveries.last.text_part.body.decoded
      expect(body).not_to include("Ana\n", "a" * 121)
    end

    it "no deja el token en la bandeja de salida ni en los registros" do
      log = StringIO.new
      sink = ActiveSupport::Logger.new(log).tap { it.level = Logger::DEBUG }
      original = ActionMailer::Base.logger
      ActionMailer::Base.logger = sink
      invite(by: owner)
      deliver(pending_events.sole)

      expect(pending_events.sole.payload.to_s).not_to include(token_from_mail.split(".").last)
      expect(log.string).not_to include(token_from_mail.split(".").last)
    ensure
      ActionMailer::Base.logger = original
    end

    it "entregar dos veces el mismo evento manda un solo correo" do
      invite(by: owner)

      2.times { deliver(pending_events.sole) }

      expect(ActionMailer::Base.deliveries.size).to eq(1)
    end

    it "un evento atrasado tras un reenvío no rompe el enlace nuevo" do
      invitation = invite(by: owner)
      with_tenant(organization) { Access::Invitations::Resend.call(inviter: inviter(owner), invitation_id: invitation.id) }
      first, second = pending_events

      deliver(second)
      digest = invitations.sole.token_digest
      deliver(first)

      expect(invitations.sole.token_digest).to eq(digest)
      expect(ActionMailer::Base.deliveries.size).to eq(1)
    end

    it "no envía una revocada" do
      invitation = invite(by: owner)
      with_tenant(organization) { Access::Invitations::Revoke.call(inviter: inviter(owner), invitation_id: invitation.id) }

      deliver(pending_events.sole)

      expect(ActionMailer::Base.deliveries).to be_empty
    end

    it "con un rechazo permanente del servidor de correo deja la invitación pendiente y no reintenta" do
      invite(by: owner)
      allow(Access::InvitationMailer).to receive(:invitation).and_raise(Net::SMTPFatalError.new("550 nope"))

      expect { deliver(pending_events.sole) }.not_to raise_error
      expect(invitations.sole.status).to eq("pending")
    end
  end
end
