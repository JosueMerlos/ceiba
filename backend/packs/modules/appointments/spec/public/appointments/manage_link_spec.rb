require "rails_helper"

# rubocop:disable RSpec/MultipleMemoizedHelpers
RSpec.describe Appointments::ManageLink do
  include ActiveSupport::Testing::TimeHelpers

  let(:organization) { create(:organization) }
  let(:company) { create_in(organization, :company, slug: "estetica-rosa") }
  let(:branch) { create_in(organization, :branch, company:) }
  let(:professional) { create_in(organization, :professional, company:) }
  let(:customer) { create_in(organization, :customer, company:) }
  let(:now) { Time.utc(2026, 12, 1, 12) }
  let(:starts_at) { Time.utc(2026, 12, 3, 15) }
  let(:appointment) { book }

  around { |example| with_tenant(organization) { travel_to(now) { example.run } } }

  def book(at: starts_at, status: "scheduled", **attributes)
    create(:appointment, professional:, branch:, customer:, starts_at: at, ends_at: at + 30.minutes, status:, **attributes)
  end

  def digest(token) = OpenSSL::Digest::SHA256.hexdigest(token)

  def row(token) = Appointments::PublicToken.find_by!(token_digest: digest(token))

  describe ".issue!" do
    it "devuelve un token de 43 caracteres y guarda solo su SHA-256", :aggregate_failures do
      token = described_class.issue!(appointment:, origin: "message", now:)

      expect(token).to match(/\A[A-Za-z0-9_-]{43}\z/)
      stored = row(token)
      expect(stored.attributes.values.map(&:to_s)).not_to include(token)
      expect(stored.attributes.slice("appointment_id", "company_id", "purpose", "origin"))
        .to eq("appointment_id" => appointment.id, "company_id" => company.id, "purpose" => "manage_appointment", "origin" => "message")
    end

    it "vence 24 h después del inicio de la cita, sin tope aunque la cita esté lejos", :aggregate_failures do
      far = book(at: starts_at + 20.days)

      expect(row(described_class.issue!(appointment:, origin: "booking", now:)).expires_at).to eq(starts_at + 24.hours)
      expect(row(described_class.issue!(appointment: far, origin: "message", now:)).expires_at).to eq(starts_at + 20.days + 24.hours)
    end

    it "dos emisiones para la misma cita dan tokens distintos" do
      expect(described_class.issue!(appointment:, origin: "message", now:)).not_to eq(described_class.issue!(appointment:, origin: "message", now:))
    end
  end

  describe ".url" do
    it "es la página de Mi cita de la empresa en el host público" do
      expect(described_class.url(company:, token: "abc")).to eq("http://example.com/c/estetica-rosa/manage/abc")
    end
  end

  describe ".resolve" do
    let!(:token) { described_class.issue!(appointment:, origin: "message", now:) }

    it "encuentra el enlace de la empresa por su digest" do
      expect(described_class.resolve(company:, token:)&.appointment_id).to eq(appointment.id)
    end

    it "no encuentra el enlace desde otra empresa de la misma organización" do
      other = create_in(organization, :company)

      expect(described_class.resolve(company: other, token:)).to be_nil
    end

    it "no encuentra el enlace desde otra organización" do
      foreign = create(:organization)
      found = with_tenant(foreign) { described_class.resolve(company: create_in(foreign, :company), token:) }

      expect(found).to be_nil
    end

    it "un valor que no puede ser un token es nil sin consultar la base", :aggregate_failures do
      queries = []
      subscriber = ActiveSupport::Notifications.subscribe("sql.active_record") { |*, payload| queries << payload[:sql] }
      results = [ "corto", "#{token[0, 42]}/", nil, 42, "#{token}x" ].map { described_class.resolve(company:, token: it) }
      ActiveSupport::Notifications.unsubscribe(subscriber)

      expect(results).to all(be_nil)
      expect(queries.grep(/public_tokens/)).to be_empty
    end

    it "encuentra también un enlace ya usado (la validez se decide aparte)" do
      described_class.consume!(row(token), now:)

      expect(described_class.resolve(company:, token:)).to be_present
    end
  end

  describe ".usable?" do
    let(:token_row) { row(described_class.issue!(appointment:, origin: "message", now:)) }

    it "sirve para una cita agendada o confirmada que no empezó", :aggregate_failures do
      expect(described_class.usable?(token_row, now:)).to be(true)
      appointment.update_columns(status: "confirmed")
      expect(described_class.usable?(token_row.reload, now:)).to be(true)
    end

    it "no sirve usado ni revocado", :aggregate_failures do
      expect(described_class.usable?(token_row.dup.tap { it.used_at = now }, now:)).to be(false)
      expect(described_class.usable?(token_row.dup.tap { it.revoked_at = now }, now:)).to be(false)
    end

    it "no sirve justo al vencer" do
      expect(described_class.usable?(token_row, now: token_row.expires_at)).to be(false)
    end

    it "no sirve si la cita ya no está por ocurrir", :aggregate_failures do
      cancelled = { cancelled_by: "customer", cancellation_reason: "customer_request" }
      { "cancelled" => cancelled, "rescheduled" => {}, "checked_in" => {}, "completed" => {}, "no_show" => {} }.each do |status, extra|
        appointment.update_columns(status:, **extra)
        expect(described_class.usable?(token_row, now:)).to be(false), status
        appointment.update_columns(status: "scheduled", cancelled_by: nil, cancellation_reason: nil)
      end
    end

    it "no sirve si la cita ya empezó aunque siga agendada" do
      expect(described_class.usable?(token_row, now: starts_at)).to be(false)
    end

    it "no sirve con el cliente archivado" do
      customer.update_columns(archived_at: now)

      expect(described_class.usable?(token_row, now:)).to be(false)
    end

    it "no sirve si la reserva es anterior a la restauración del cliente, también tras moverla", :aggregate_failures do
      moved = book(at: starts_at + 1.hour, rescheduled_from_id: appointment.id, created_at: now + 1.hour)
      appointment.update_columns(status: "rescheduled")
      moved_row = row(described_class.issue!(appointment: moved, origin: "message", now:))
      customer.update_columns(restored_at: now + 30.minutes)

      expect(described_class.usable?(moved_row, now: now + 2.hours)).to be(false)
      customer.update_columns(restored_at: now - 1.day)
      expect(described_class.usable?(moved_row, now: now + 2.hours)).to be(true)
    end
  end

  describe ".consume! y .revoke_all!" do
    it "consume! marca el usado; revoke_all! revoca los demás vivos de esa cita y no los de otra", :aggregate_failures do
      used = row(described_class.issue!(appointment:, origin: "message", now:))
      sibling = row(described_class.issue!(appointment:, origin: "booking", now:))
      other = row(described_class.issue!(appointment: book(at: starts_at + 2.hours), origin: "message", now:))

      described_class.consume!(used, now:)
      described_class.revoke_all!(appointment_id: appointment.id, now:)

      expect([ used.reload.used_at, used.revoked_at ]).to eq([ now, nil ])
      expect(sibling.reload.revoked_at).to eq(now)
      expect(other.reload.revoked_at).to be_nil
    end

    it "revoke_all! no vuelve a fechar un enlace ya revocado" do
      revoked = row(described_class.issue!(appointment:, origin: "message", now:))
      described_class.revoke_all!(appointment_id: appointment.id, now:)

      expect { described_class.revoke_all!(appointment_id: appointment.id, now: now + 1.hour) }.not_to(change { revoked.reload.revoked_at })
    end
  end
end
# rubocop:enable RSpec/MultipleMemoizedHelpers
