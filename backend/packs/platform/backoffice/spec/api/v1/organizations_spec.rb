require "swagger_helper"

# rswag requires the `let` to be named like the header parameter.
# rubocop:disable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup, RSpec/EmptyLineAfterHook

# Contract of what the operator does with organizations and support grants. Only on the back-office host.
RSpec.describe "API v1: organizaciones de plataforma" do
  before do
    travel_to(Time.utc(2026, 1, 15, 12, 0, 10))
    host!(StaffAuthenticationHelpers::HOST)
  end

  let(:staff) { create(:platform_staff, :enrolled) }
  let(:csrf) { sign_in_staff(staff) }
  let(:setup) { new_support_organization }
  let(:organization_id) { setup[:organization].id }
  let(:company_id) { setup[:company].id }
  let("Origin") { StaffAuthenticationHelpers::ORIGIN }
  let("X-CSRF-Token") { csrf }

  before { csrf }

  def self.data(component) = { type: :object, properties: { data: { "$ref" => "#/components/schemas/#{component}" } }, required: %w[data], additionalProperties: false }

  def self.page_of(component)
    { type: :object, properties: { data: { type: :array, items: { "$ref" => "#/components/schemas/#{component}" } },
                                   page: { "$ref" => "#/components/schemas/PageInfo" } },
      required: %w[data page], additionalProperties: false }
  end

  def self.problem(status, description, component: "Problem", &block)
    response status, description do
      schema "$ref" => "#/components/schemas/#{component}"
      instance_eval(&block)
      run_test!
    end
  end

  def self.platform(csrf: false)
    tags "Plataforma"
    produces "application/json", "application/problem+json"
    security [ { platformCookieAuth: [] } ]
    return unless csrf

    parameter name: "Origin", in: :header, type: :string, required: false, description: "Debe ser el origen del back-office"
    parameter name: "X-CSRF-Token", in: :header, type: :string, required: true
  end

  path "/api/v1/platform/slug_availability" do
    get "Comprueba si un enlace público está libre" do
      platform
      parameter name: :slug, in: :query, type: :string, required: true

      response "200", "disponible, u ocupado con alternativas" do
        schema data("PlatformSlugAvailability")
        let(:slug) { setup[:company].slug }
        run_test!
      end
    end
  end

  path "/api/v1/platform/organizations" do
    get "Lista las organizaciones" do
      platform
      parameter name: :q, in: :query, type: :string, required: false, description: "Nombre, enlace o correo del dueño"
      parameter name: :status, in: :query, type: :string, required: false, enum: %w[active suspended]
      parameter name: :owner_invitation, in: :query, type: :string, required: false, enum: %w[unaccepted],
                description: "Solo las que aún no tienen dueño porque no aceptó la invitación"
      parameter name: :after, in: :query, type: :string, required: false

      response "200", "de a 25, de la más nueva a la más antigua" do
        schema page_of("PlatformOrganizationSummary")
        # `status` is also a method of the request session: without a value rswag would send its answer.
        let(:status) { "active" }
        before { setup }
        run_test!
      end

      problem("400", "filtro o cursor no válido") { let(:status) { "otro" } }
    end

    post "Da de alta una organización con su primera empresa y sucursal" do
      platform(csrf: true)
      consumes "application/json"
      parameter name: :signup, in: :body, required: true, schema: {
        type: :object,
        properties: {
          organization: { type: :object, properties: { name: { type: :string }, legal_name: { type: :string },
                                                       baseline_no_show_percent: { type: :integer, minimum: 0, maximum: 100 } }, required: %w[name] },
          company: { type: :object, properties: { name: { type: :string }, slug: { type: :string }, business_type: { type: :string },
                                                  currency: { type: :string } }, required: %w[name] },
          branch: { type: :object, properties: { name: { type: :string }, address: { type: :string }, phone_e164: { type: :string },
                                                 time_zone: { type: :string } }, required: %w[name] },
          owner: { type: :object, description: "Se le envía una invitación de Dueño",
                   properties: { full_name: { type: :string }, email: { type: :string } }, required: %w[full_name email] }
        },
        required: %w[organization company branch]
      }
      let(:signup) do
        { organization: { name: "Clínica Sonrisas" }, company: { name: "Sonrisas", slug: "sonrisas", business_type: "dental", currency: "NIO" },
          branch: { name: "Centro", time_zone: "America/Managua" } }
      end

      response "201", "creada" do
        schema data("PlatformOrganization")
        run_test!
      end

      problem("400", "falta una sección o hay campos desconocidos", component: "ValidationProblem") { let(:signup) { { organization: { name: "X" } } } }
      problem("422", "datos no válidos", component: "ValidationProblem") do
        let(:signup) { { organization: { name: "" }, company: { name: "A", slug: "a" }, branch: { name: "B" } } }
      end
    end
  end

  path "/api/v1/platform/organizations/{organization_id}/owner_invitation" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid
    before { Access::OwnerInvitations.invite(organization: setup[:organization], email: "duena@sonrisas.test", full_name: "Dueña", operator_id: staff.id) }

    delete "Revoca la invitación al dueño" do
      platform(csrf: true)

      response("204", "revocada") { run_test! }
      problem("404", "no hay invitación sin aceptar") { let(:organization_id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/platform/organizations/{organization_id}/owner_invitation/resend" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid
    before { Access::OwnerInvitations.invite(organization: setup[:organization], email: "duena@sonrisas.test", full_name: "Dueña", operator_id: staff.id) }

    post "Reenvía la invitación al dueño" do
      platform(csrf: true)

      response "200", "reenviada" do
        schema data("PlatformOwnerInvitation")
        run_test!
      end
      problem("404", "no hay invitación sin aceptar") { let(:organization_id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/platform/organizations/{id}" do
    parameter name: :id, in: :path, type: :string, format: :uuid

    get "Detalle de una organización" do
      platform

      response "200", "empresas, sucursales, módulos y dueño" do
        schema data("PlatformOrganization")
        let(:id) { organization_id }
        run_test!
      end

      problem("404", "no existe") { let(:id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/platform/organizations/{organization_id}/companies/{company_id}/modules/{key}" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid
    parameter name: :company_id, in: :path, type: :string, format: :uuid
    parameter name: :key, in: :path, type: :string

    put "Activa o desactiva un módulo de una empresa" do
      platform(csrf: true)
      consumes "application/json"
      parameter name: :body, in: :body, required: true, schema: { type: :object, properties: { enabled: { type: :boolean } }, required: %w[enabled] }
      let(:key) { "appointments" }
      let(:body) { { enabled: false } }

      response "200", "estado resultante" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: {
          data: { type: :object, required: %w[key enabled changed], additionalProperties: false,
                  properties: { key: { type: :string }, enabled: { type: :boolean }, changed: { type: :boolean } } }
        }
        run_test!
      end

      problem("400", "`enabled` no es true ni false") { let(:body) { { enabled: "no" } } }
      problem("404", "la empresa no es de la organización") { let(:company_id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/platform/metrics" do
    get "Métricas de todos los negocios activos, sin datos personales" do
      platform
      parameter name: :period, in: :query, type: :string, required: false, enum: %w[4_weeks 8_weeks since_signup],
                description: "Semanas completas; por defecto, 4. Límite: 30 por minuto y persona"

      response "200", "por nombre; las que aún no tienen una semana completa no salen" do
        schema data("PlatformMetrics")
        let(:period) { "4_weeks" }
        before { setup[:organization].update!(created_at: 3.months.ago) }
        run_test!
      end

      problem("400", "periodo no válido") { let(:period) { "mes" } }
    end
  end

  path "/api/v1/platform/organizations/{organization_id}/metrics" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid

    get "Métricas de un negocio, semana a semana" do
      platform
      parameter name: :period, in: :query, type: :string, required: false, enum: %w[4_weeks 8_weeks since_signup],
                description: "Por defecto, 8 semanas"

      response "200", "la fila del negocio y sus semanas, de la más antigua a la más nueva" do
        schema data("PlatformOrganizationMetrics")
        let(:period) { "since_signup" }
        before { setup[:organization].update!(created_at: 3.months.ago) }
        run_test!
      end

      problem("400", "periodo no válido") { let(:period) { "mes" } }
      problem("404", "no existe o está suspendida") { let(:organization_id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/platform/organizations/{organization_id}/no_show_baseline" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid

    baseline_result = { type: :object, required: %w[data], additionalProperties: false, properties: {
      data: { type: :object, required: %w[percent changed], additionalProperties: false,
              properties: { percent: { type: :integer, nullable: true }, changed: { type: :boolean } } }
    } }

    put "Guarda o cambia las ausencias que declaró el negocio antes de Ceiba" do
      platform(csrf: true)
      consumes "application/json"
      parameter name: :body, in: :body, required: true,
                schema: { type: :object, properties: { percent: { type: :integer, minimum: 0, maximum: 100 } }, required: %w[percent] }
      let(:body) { { percent: 18 } }

      response "200", "valor resultante (repetir no cambia nada)" do
        schema baseline_result
        run_test!
      end

      problem("400", "`percent` no es un entero") { let(:body) { { percent: "18" } } }
      problem("404", "no existe o está suspendida") { let(:organization_id) { SecureRandom.uuid_v7 } }
      problem("422", "fuera de rango (`tenancy.no_show_baseline_invalid`)", component: "ValidationProblem") { let(:body) { { percent: 101 } } }
    end

    delete "Quita el dato" do
      platform(csrf: true)

      response "200", "sin dato" do
        schema baseline_result
        run_test!
      end

      problem("404", "no existe o está suspendida") { let(:organization_id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/platform/organizations/{organization_id}/suspension" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid

    suspension_result = { type: :object, required: %w[data], additionalProperties: false, properties: {
      data: { type: :object, required: %w[status changed], additionalProperties: false,
              properties: { status: { type: :string, enum: %w[active suspended] }, changed: { type: :boolean } } }
    } }

    post "Suspende la organización" do
      platform(csrf: true)
      consumes "application/json"
      parameter name: :body, in: :body, required: true, schema: { type: :object, properties: { reason: { type: :string, maxLength: 500 } }, required: %w[reason] }
      let(:body) { { reason: "Fin del piloto" } }

      response "200", "suspendida (repetir no cambia nada)" do
        schema suspension_result
        run_test!
      end

      problem("422", "sin motivo (`tenancy.suspension_invalid`)", component: "ValidationProblem") { let(:body) { { reason: "" } } }
    end

    delete "Reactiva la organización" do
      platform(csrf: true)

      response "200", "activa" do
        schema suspension_result
        run_test!
      end

      problem("404", "no existe") { let(:organization_id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/platform/organizations/{organization_id}/support_grants" do
    parameter name: :organization_id, in: :path, type: :string, format: :uuid

    get "Historial de accesos de soporte" do
      platform
      parameter name: :after, in: :query, type: :string, required: false

      response "200", "de a 25, del más nuevo al más antiguo" do
        schema page_of("PlatformSupportGrant")
        before { create_grant(self, csrf, organization_id) }
        run_test!
      end
    end

    post "Abre un acceso de soporte de solo lectura" do
      platform(csrf: true)
      consumes "application/json"
      parameter name: :body, in: :body, required: true, schema: {
        type: :object, properties: { reason: { type: :string, minLength: 20, maxLength: 500 }, duration_minutes: { type: :integer, enum: [ 30, 60, 240 ] } },
        required: %w[reason duration_minutes]
      }
      let(:body) { { reason: "El negocio pide revisar su agenda", duration_minutes: 60 } }

      response "201", "creado" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: {
          data: { type: :object, required: %w[id expires_at], additionalProperties: false,
                  properties: { id: { type: :string, format: :uuid }, expires_at: { type: :string, format: "date-time" } } }
        }
        run_test!
      end

      problem("409", "la organización está suspendida (`platform.organization_suspended`)") do
        before { Tenancy::ChangeOrganizationStatus.suspend(organization_id:, reason: "Fin del piloto") }
      end
      problem("422", "motivo corto o duración no permitida", component: "ValidationProblem") { let(:body) { { reason: "corto", duration_minutes: 60 } } }
    end
  end

  path "/api/v1/platform/support_grants/{id}" do
    parameter name: :id, in: :path, type: :string, format: :uuid

    delete "Revoca un acceso y sus sesiones" do
      platform(csrf: true)

      response "204", "revocado (repetir no cambia nada)" do
        let(:id) { create_grant(self, csrf, organization_id) }
        run_test!
      end

      problem("404", "no existe") { let(:id) { SecureRandom.uuid_v7 } }
    end
  end

  path "/api/v1/platform/support_grants/{id}/handoff" do
    parameter name: :id, in: :path, type: :string, format: :uuid

    post "Código de un solo uso para entrar al panel" do
      platform(csrf: true)

      response "201", "vence en 60 segundos; solo el operador dueño del acceso" do
        schema type: :object, required: %w[data], additionalProperties: false, properties: {
          data: { type: :object, required: %w[handoff_token expires_at url], additionalProperties: false,
                  properties: { handoff_token: { type: :string }, expires_at: { type: :string, format: "date-time" }, url: { type: :string } } }
        }
        let(:id) { create_grant(self, csrf, organization_id) }
        run_test!
      end

      problem("404", "de otro operador, revocado o vencido") { let(:id) { SecureRandom.uuid_v7 } }
    end
  end
end
# rubocop:enable RSpec/VariableName, RSpec/VariableDefinition, RSpec/MultipleMemoizedHelpers, RSpec/EmptyExampleGroup, RSpec/ScatteredSetup, RSpec/EmptyLineAfterHook
