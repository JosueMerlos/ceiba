require "swagger_helper"

# rswag requires the `let` to be named like the header parameter.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup
RSpec.describe "API v1: aceptar una invitación" do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:inviter) { user_with_role("org_owner", world) }
  let(:invitation) { invite!(organization:, by: inviter, branch_id: world.branch_a1.id) }
  let(:token) { invitation.last }
  let("X-CSRF-Token") { nil }

  def self.data(component) = { type: :object, required: %w[data], additionalProperties: false, properties: { data: { "$ref" => "#/components/schemas/#{component}" } } }

  def self.problem(status, description, component: "Problem", &block)
    response status, description do
      schema "$ref" => "#/components/schemas/#{component}"
      instance_eval(&block) if block
      run_test!
    end
  end

  def self.invitation_operation(description)
    tags "Invitaciones"
    description(description)
    produces "application/json", "application/problem+json"
  end

  # An owner invitation, accepted up to the point where only the second factor is missing.
  def self.as_half_accepted_owner
    let(:staff) { create(:platform_staff) }
    let(:invitation) { invite!(organization:, by: Access::Invitations::Inviter.staff(staff.id), role_key: "org_owner") }
    let!(:owner_csrf) do
      post "/api/v1/invitations/#{token}/accept", as: :json,
           params: { full_name: "Dueña", password: "una clave bien larga", privacy_accepted: true }
      response.parsed_body.dig("data", "csrf_token")
    end
    let("X-CSRF-Token") { owner_csrf }
  end

  path "/api/v1/invitations/{token}" do
    parameter name: :token, in: :path, type: :string

    get "Consulta una invitación" do
      invitation_operation "Pública: la autoriza el token del enlace. Una inexistente y una de una organización inexistente responden igual."
      security []

      response "200", "lo que se muestra antes de aceptar" do
        schema data("InvitationDetails")
        run_test!
      end
      problem("404", "no existe") { let(:token) { "#{SecureRandom.uuid_v7}.inventado" } }
      problem("410", "vencida, revocada o ya usada") do
        before { with_tenant(organization) { invitation.first.update_columns(expires_at: 1.day.ago) } }
      end
    end
  end

  path "/api/v1/invitations/{token}/accept" do
    parameter name: :token, in: :path, type: :string

    post "Acepta una invitación" do
      invitation_operation "Sin sesión crea la cuenta y exige aceptar el aviso de privacidad; con la sesión de esa dirección solo la une " \
                           "(y entonces exige `X-CSRF-Token`)."
      security [ {}, { cookieAuth: [] } ]
      consumes "application/json"
      parameter name: "X-CSRF-Token", in: :header, type: :string, required: false
      parameter name: :body, in: :body, required: true, schema: {
        type: :object, properties: { full_name: { type: :string }, password: { type: :string }, privacy_accepted: { type: :boolean } }
      }
      let(:body) { { full_name: "Persona Nueva", password: "una clave bien larga", privacy_accepted: true } }

      response "200", "aceptada, o falta el 2FA" do
        schema data("InvitationAcceptance")
        run_test!
      end
      problem("409", "la dirección ya tiene cuenta") { before { create(:user, email: "nueva@ceiba.test") } }
      problem("422", "datos no válidos", component: "ValidationProblem") { let(:body) { { full_name: "A", password: "corta", privacy_accepted: true } } }
    end
  end

  path "/api/v1/invitations/{token}/accept/totp" do
    parameter name: :token, in: :path, type: :string

    post "Inicia el 2FA de quien va a ser dueño" do
      invitation_operation "Exige la sesión de la dirección invitada."
      security [ { cookieAuth: [] } ]
      parameter name: "X-CSRF-Token", in: :header, type: :string, required: true
      as_half_accepted_owner

      response "200", "QR, clave y códigos de respaldo" do
        schema data("TotpEnrollment")
        run_test!
      end
      problem("404", "no es una invitación de dueño o no existe") do
        let!(:owner_csrf) { sign_in(create(:user)).csrf_token }
        let(:token) { "#{organization.id}.otro" }
      end
    end
  end

  path "/api/v1/invitations/{token}/accept/totp/confirmation" do
    parameter name: :token, in: :path, type: :string

    post "Confirma el 2FA y toma la organización" do
      invitation_operation "Con el código correcto la cuenta queda como único dueño."
      security [ { cookieAuth: [] } ]
      consumes "application/json"
      parameter name: "X-CSRF-Token", in: :header, type: :string, required: true
      parameter name: :body, in: :body, required: true, schema: { type: :object, required: %w[totp_code], properties: { totp_code: { type: :string } } }
      as_half_accepted_owner
      let(:secret) do
        post "/api/v1/invitations/#{token}/accept/totp", headers: { "X-CSRF-Token" => owner_csrf }, as: :json
        response.parsed_body.dig("data", "secret_key")
      end
      let(:body) { { totp_code: ROTP::TOTP.new(secret.delete(" ")).now } }

      response "200", "aceptada" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: {
          data: { type: :object, required: %w[status organization_id], additionalProperties: false,
                  properties: { status: { type: :string, enum: %w[accepted] }, organization_id: { type: :string, format: :uuid } } }
        }
        run_test!
      end
      problem("422", "código incorrecto") { let(:body) { secret && { totp_code: "000000" } } }
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup
