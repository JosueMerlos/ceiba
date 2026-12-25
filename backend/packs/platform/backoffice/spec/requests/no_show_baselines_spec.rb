require "rails_helper"

# The operator records, changes and removes how often customers failed to show up before the business joined.
RSpec.describe "Dato inicial de ausencias en el back-office" do
  let(:staff) { create(:platform_staff, :enrolled) }
  let!(:csrf) { sign_in_staff(staff) }
  let(:organization) { new_support_organization[:organization] }
  let(:path) { "/api/v1/platform/organizations/#{organization.id}/no_show_baseline" }

  def data = response.parsed_body["data"]

  def stored = Tenancy::Directory.organization!(organization.id).baseline_no_show_percent

  def operator_write(verb, url, body = {}, token: csrf, host: StaffAuthenticationHelpers::HOST)
    host!(host)
    public_send(verb, url, params: body, headers: staff_headers(token), as: :json)
  end

  it "lo guarda, lo cambia y lo quita", :aggregate_failures do
    operator_write(:put, path, { percent: 18 })
    expect(data).to eq("percent" => 18, "changed" => true)

    operator_write(:put, path, { percent: 18 })
    expect(data).to eq("percent" => 18, "changed" => false)

    operator_write(:delete, path)
    expect(data).to eq("percent" => nil, "changed" => true)
    expect(stored).to be_nil
  end

  [ 9.5, "18", true, nil ].each do |percent|
    it "rechaza #{percent.inspect} con 400 sin escribir" do
      operator_write(:put, path, { percent: })

      expect(response).to have_http_status(:bad_request)
      expect(stored).to be_nil
    end
  end

  it "un valor fuera de rango es 422 en percent" do
    operator_write(:put, path, { percent: 101 })

    expect(response).to have_http_status(:unprocessable_content)
    expect(response.parsed_body["code"]).to eq("tenancy.no_show_baseline_invalid")
    expect(response.parsed_body["errors"].first["field"]).to eq("percent")
  end

  it "sin CSRF, sin sesión o desde el host del panel responde el 404 uniforme", :aggregate_failures do
    operator_write(:put, path, { percent: 10 }, token: nil)
    expect(response).to have_http_status(:not_found)

    operator_write(:put, path, { percent: 10 }, host: "www.example.com")
    expect(response).to have_http_status(:not_found)

    reset!
    host!(StaffAuthenticationHelpers::HOST)
    put path, params: { percent: 10 }, headers: staff_headers(csrf), as: :json
    expect(response).to have_http_status(:not_found)

    expect(stored).to be_nil
  end

  it "una organización suspendida o inexistente responde el mismo 404" do
    operator_write(:put, "/api/v1/platform/organizations/#{SecureRandom.uuid_v7}/no_show_baseline", { percent: 10 })
    missing = response.parsed_body.slice("code", "status")

    Tenancy::ChangeOrganizationStatus.suspend(organization_id: organization.id, reason: "Fin del piloto")
    operator_write(:put, path, { percent: 10 })

    expect(response).to have_http_status(:not_found)
    expect(response.parsed_body.slice("code", "status")).to eq(missing)
  end

  describe "en el alta" do
    def sign_up(baseline)
      organization = { name: "Clínica Base" }
      organization[:baseline_no_show_percent] = baseline unless baseline == :absent
      operator_write(:post, "/api/v1/platform/organizations", {
        organization:, company: { name: "Base", slug: "base-ausencias", business_type: "dental", currency: "NIO" },
        branch: { name: "Centro", time_zone: "America/Managua" }
      })
    end

    def created = Tenancy::OperatorDirectory.organizations.find_by(name: "Clínica Base")

    it "lo guarda y queda en el registro del alta", :aggregate_failures do
      sign_up(18)

      expect(response).to have_http_status(:created)
      expect(created.baseline_no_show_percent).to eq(18)
      event = with_tenant(created) { Audit::Event.find_by!(action: "organization.provisioned") }
      expect(event.after).to include("baseline_no_show_percent" => 18)
    end

    it "sin el campo queda sin dato" do
      sign_up(:absent)

      expect(created.baseline_no_show_percent).to be_nil
    end

    it "como texto es 400" do
      sign_up("18")

      expect(response).to have_http_status(:bad_request)
      expect(created).to be_nil
    end

    it "fuera de rango es 422 en su campo" do
      sign_up(101)

      expect(response).to have_http_status(:unprocessable_content)
      expect(response.parsed_body["errors"].map { it["field"] }).to include("organization.baseline_no_show_percent")
      expect(created).to be_nil
    end
  end

  it "el panel del negocio no recibe el dato" do
    operator_write(:put, path, { percent: 18 })

    expect(Tenancy::OrganizationSerializer.new(Tenancy::Directory.organization!(organization.id)).serializable_hash.keys.map(&:to_s))
      .not_to include("baseline_no_show_percent")
  end
end
