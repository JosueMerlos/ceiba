require "rails_helper"

RSpec.describe Access::Invitation do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:connection) { ApplicationRecord.connection }

  def invitation_with(email)
    with_tenant(organization) { build(:invitation, email:) }
  end

  it "es una tabla tenant" do
    expect(Database::TenantTables.names).to include("invitations")
  end

  describe "correo" do
    it "se guarda en minúsculas, sin espacios al borde y normalizado con NFKC" do
      invitation = create_in(organization, :invitation, email: "  ＡＮＡ＠ｃｅｉｂａ．ｔｅｓｔ ")

      expect(invitation.email).to eq("ana@ceiba.test")
    end

    { "espacio de ancho cero" => "​", "espacio de no separación" => " ", "salto de línea" => "\n", "marca de dirección" => "‮" }.each do |name, char|
      it "rechaza un #{name} en medio del correo" do
        invitation = invitation_with("an#{char}a@ceiba.test")

        with_tenant(organization) { expect(invitation).not_to be_valid }
        expect(invitation.errors[:email]).to be_present
      end
    end
  end

  describe "nombre" do
    { "de más de 120 caracteres" => "a" * 121, "con un salto de línea" => "Ana\nEntre en otro.sitio" }.each do |name, value|
      it "rechaza uno #{name}, porque se imprime en el correo" do
        invitation = with_tenant(organization) { build(:invitation, full_name: value) }

        with_tenant(organization) { expect(invitation).not_to be_valid }
        expect(invitation.errors[:full_name]).to be_present
      end
    end
  end

  describe "restricciones de la base" do
    it "rechaza una segunda invitación pendiente al mismo correo en la organización" do
      create_in(organization, :invitation, email: "ana@ceiba.test")

      expect { create_in(organization, :invitation, email: "ana@ceiba.test") }.to raise_error(ActiveRecord::RecordNotUnique)
    end

    it "permite el mismo correo en otra organización" do
      create_in(organization, :invitation, email: "ana@ceiba.test")

      expect { create_in(create(:organization), :invitation, email: "ana@ceiba.test") }.not_to raise_error
    end

    it "permite una nueva cuando la anterior fue revocada" do
      create_in(organization, :invitation, email: "ana@ceiba.test", revoked_at: Time.current)

      expect { create_in(organization, :invitation, email: "ana@ceiba.test") }.not_to raise_error
    end

    it "rechaza una invitación aceptada y revocada a la vez" do
      user = create(:user)
      invitation = create_in(organization, :invitation)

      expect do
        with_tenant(organization) { savepoint { invitation.update_columns(accepted_at: Time.current, accepted_user_id: user.id, revoked_at: Time.current) } }
      end.to raise_error(ActiveRecord::StatementInvalid, /chk_invitations_single_outcome/)
    end

    it "rechaza una sucursal de otra organización" do
      other = create(:organization)
      other_branch = with_tenant(other) { create(:branch, company: create(:company)) }
      company = create_in(organization, :company)

      expect do
        create_in(organization, :invitation, role_key: "receptionist", company_id: company.id, branch_id: other_branch.id)
      end.to raise_error(ActiveRecord::InvalidForeignKey)
    end
  end

  describe "#status" do
    it "distingue vigente, vencida, aceptada y revocada" do
      freeze_time do
        with_tenant(organization) do
          expect(described_class.new(expires_at: 1.second.from_now).status).to eq("pending")
          expect(described_class.new(expires_at: Time.current).status).to eq("expired")
          expect(described_class.new(expires_at: 1.day.ago, accepted_at: Time.current).status).to eq("accepted")
          expect(described_class.new(expires_at: 1.day.from_now, revoked_at: Time.current).status).to eq("revoked")
        end
      end
    end
  end
end
