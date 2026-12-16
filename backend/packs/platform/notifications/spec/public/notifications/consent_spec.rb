require "rails_helper"

RSpec::Matchers.define_negated_matcher :not_change, :change

RSpec.describe Notifications::Consent do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company) }
  let(:customer) { create_in(organization, :customer, company:) }
  let(:actor_id) { SecureRandom.uuid }

  around { |example| with_tenant(organization) { example.run } }

  def grant(**overrides)
    described_class.grant(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry",
                          evidence: { actor_id: }, **overrides)
  end

  def revoke(**overrides)
    described_class.revoke(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry", **overrides)
  end

  def rows = Notifications::CustomerConsent.where(customer_id: customer.id).order(:granted_at)
  def consent_events = Events::OutboxEvent.where(name: "platform.customer_consent_changed.v1").order(:id)

  describe ".grant" do
    it "crea un consentimiento vigente con su fuente, la versión del aviso y la fecha" do
      freeze_time do
        record = grant

        expect(record.to_h).to include(purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry",
                                       notice_version: "draft-1", granted_at: Time.current, revoked_at: nil)
        expect(rows.sole.evidence).to eq("actor_id" => actor_id)
      end
    end

    it "con uno vigente no crea otra fila, ni evento, ni auditoría", :aggregate_failures do
      first = grant

      expect { expect(grant.id).to eq(first.id) }
        .to not_change(rows, :count).and not_change(consent_events, :count).and(not_change { Audit::Event.count })
    end

    it "publica el cambio sin datos personales y lo audita por id", :aggregate_failures do
      record = grant

      expect(consent_events.sole.payload).to eq(
        "consent_id" => record.id, "company_id" => company.id, "customer_id" => customer.id,
        "purpose" => "appointment_reminders", "channel" => "whatsapp", "change" => "granted", "source" => "staff_entry"
      )
      audit = Audit::Event.find_by!(action: "consent.granted")
      expect([ audit.auditable_id, audit.metadata ]).to eq([ record.id, { "purpose" => "appointment_reminders", "channel" => "whatsapp", "source" => "staff_entry" } ])
    end

    it "descarta de la evidencia las claves que no están permitidas" do
      grant(evidence: { actor_id:, ip: "10.0.0.1", phone: "+50588123456", note: "libre" })

      expect(rows.sole.evidence).to eq("actor_id" => actor_id, "ip" => "10.0.0.1")
    end

    it "rechaza un canal, una finalidad o una fuente desconocidos", :aggregate_failures do
      expect { grant(channel: "sms") }.to raise_error(ActiveRecord::RecordInvalid)
      expect { grant(purpose: "marketing") }.to raise_error(ActiveRecord::RecordInvalid)
      expect { grant(source: "rumor") }.to raise_error(ActiveRecord::RecordInvalid)
    end

    it "admite la fuente self_service (el cliente desde su enlace), también en la base de datos", :aggregate_failures do
      expect(grant(source: "self_service").source).to eq("self_service")
      expect(Notifications::CustomerConsent.where(customer_id: customer.id, source: "self_service").count).to eq(1)
    end

    it "rechaza un cliente de otra empresa de la misma organización" do
      other = create(:customer, company: create(:company))

      expect { grant(customer: other.id) }.to raise_error(Notifications::UnknownCustomer)
    end

    it "un cliente archivado no admite consentimientos nuevos: es un error de validación, como editarlo" do
      archived = create(:customer, company:)
      Customers::Archive.call(customer: archived)

      expect { grant(customer: archived.id) }
        .to raise_error(ActiveRecord::RecordInvalid) { |error| expect(error.record.errors.of_kind?(:base, :archived)).to be(true) }
    end

    it "si el índice único sigue rechazando sin un consentimiento vigente, reintenta una sola vez y falla" do
      allow(Notifications::CustomerConsent).to receive(:new).and_wrap_original do |original, **attributes|
        original.call(**attributes).tap { |consent| allow(consent).to receive(:save!).and_raise(ActiveRecord::RecordNotUnique) }
      end

      expect { grant }.to raise_error(ActiveRecord::RecordNotUnique)
      expect(Notifications::CustomerConsent).to have_received(:new).twice
    end

    it "rechaza un cliente de otra organización" do
      foreign = create_in(create(:organization), :customer)

      expect { grant(customer: foreign.id) }.to raise_error(Notifications::UnknownCustomer)
    end
  end

  describe ".revoke" do
    it "revocar y volver a otorgar deja el historial con las 2 filas, fechas, fuentes y versión", :aggregate_failures do
      granted_at = Time.zone.parse("2026-12-01 10:00")
      revoked_at = Time.zone.parse("2026-12-03 09:00")
      regranted_at = Time.zone.parse("2026-12-05 16:30")
      travel_to(granted_at) { grant(source: "public_booking", evidence: { ip: "10.0.0.1" }) }
      travel_to(revoked_at) { revoke(source: "whatsapp_reply", evidence: { message_id: "wamid.1" }) }
      travel_to(regranted_at) { grant }

      history = described_class.history(company:, customer: customer.id)

      expect(history.map { |record| record.to_h.slice(:source, :notice_version, :granted_at, :revoked_at, :revoke_source) }).to eq([
        { source: "staff_entry", notice_version: "draft-1", granted_at: regranted_at, revoked_at: nil, revoke_source: nil },
        { source: "public_booking", notice_version: "draft-1", granted_at:, revoked_at:, revoke_source: "whatsapp_reply" }
      ])
      expect(rows.first.revoke_evidence).to eq("message_id" => "wamid.1")
    end

    it "sin consentimiento vigente devuelve nil y no publica nada" do
      expect { expect(revoke).to be_nil }.not_to change(consent_events, :count)
    end

    it "publica el cambio con la fuente de la revocación" do
      grant
      revoke(source: "whatsapp_reply")

      expect(consent_events.last.payload).to include("change" => "revoked", "source" => "whatsapp_reply")
    end
  end

  describe ".current" do
    it "es por canal: aceptar WhatsApp no da consentimiento para correo", :aggregate_failures do
      grant(channel: "whatsapp")

      expect(described_class.current(company:, customer: customer.id, purpose: "appointment_reminders", channel: "whatsapp")).to be_present
      expect(described_class.current(company:, customer: customer.id, purpose: "appointment_reminders", channel: "email")).to be_nil
    end
  end

  describe ".latest" do
    it "da el último consentimiento de cada canal, vigente o retirado, y filtra por propósito", :aggregate_failures do
      travel_to(2.days.ago) { grant }
      travel_to(1.day.ago) { revoke }
      renewed = grant

      expect(described_class.latest(company:, customer: customer.id, purpose: "appointment_reminders").map(&:id)).to eq([ renewed.id ])
      expect(described_class.latest(company:, customer: customer.id, purpose: "appointment_confirmation")).to eq([])
    end

    it "con un canal retirado y sin renovar, da el retirado" do
      grant
      revoke

      expect(described_class.latest(company:, customer: customer.id).map(&:current?)).to eq([ false ])
    end
  end

  describe ".find" do
    it "da el consentimiento del cliente por su id" do
      consent = grant

      expect(described_class.find(company:, customer: customer.id, id: consent.id).id).to eq(consent.id)
    end

    it "el de otro cliente no existe para este" do
      other = create_in(organization, :customer, company:)
      consent = described_class.grant(company:, customer: other.id, purpose: "appointment_reminders", channel: "whatsapp", source: "staff_entry")

      expect { described_class.find(company:, customer: customer.id, id: consent.id) }.to raise_error(ActiveRecord::RecordNotFound)
    end
  end

  it "la base de datos impide dos consentimientos vigentes para el mismo canal" do
    create(:customer_consent, customer:)

    expect { savepoint { create(:customer_consent, customer:) } }.to raise_error(ActiveRecord::RecordNotUnique)
  end
end
