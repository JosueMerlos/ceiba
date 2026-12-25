# OpenAPI schemas of the back-office pack (loaded by spec/swagger_helper.rb).
OpenapiComponents.register(
  PlatformStaff: {
    type: :object,
    description: "Operador de la plataforma. No tiene relación con los usuarios del panel",
    properties: { id: { type: :string, format: :uuid }, email: { type: :string, format: :email }, full_name: { type: :string } },
    required: %i[id email full_name],
    additionalProperties: false
  },
  PlatformSession: {
    type: :object,
    description: "Sesión completa de operador y el token CSRF que debe enviar en `X-CSRF-Token` en toda mutación",
    properties: {
      staff: { "$ref" => "#/components/schemas/PlatformStaff" },
      csrf_token: { type: :string },
      expires_at: { type: :string, format: "date-time", description: "Caducidad ABSOLUTA (UTC); la inactividad de 30 min es aparte" }
    },
    required: %i[staff csrf_token expires_at],
    additionalProperties: false
  },
  PlatformPendingSession: {
    type: :object,
    description: "La contraseña fue aceptada y falta el segundo factor (10 minutos para completarlo)",
    properties: {
      step: { type: :string, enum: %w[verify enroll], description: "`enroll` en el primer ingreso" },
      csrf_token: { type: :string },
      expires_at: { type: :string, format: "date-time" }
    },
    required: %i[step csrf_token expires_at],
    additionalProperties: false
  },
  PlatformEnrollment: {
    type: :object,
    description: "Datos para activar el segundo factor. No se vuelven a mostrar",
    properties: {
      qr_svg: { type: :string },
      secret_key: { type: :string },
      backup_codes: { type: :array, items: { type: :string }, minItems: 8, maxItems: 8 }
    },
    required: %i[qr_svg secret_key backup_codes],
    additionalProperties: false
  },
  PlatformOwnerInvitation: {
    type: :object, required: %w[email full_name status sent_at expires_at], additionalProperties: false,
    description: "La invitación al dueño que sigue sin aceptar.",
    properties: {
      email: { type: :string }, full_name: { type: :string }, status: { type: :string, enum: %w[pending expired] },
      sent_at: { type: :string, format: "date-time", description: "Último envío: cada reenvío la renueva" },
      expires_at: { type: :string, format: "date-time" }
    }
  },
  PlatformOrganizationSummary: {
    type: :object,
    description: "Fila del listado de organizaciones",
    properties: {
      id: { type: :string, format: :uuid }, name: { type: :string }, status: { type: :string, enum: %w[active suspended] },
      created_at: { type: :string, format: "date-time" }, companies_count: { type: :integer }, branches_count: { type: :integer },
      slugs: { type: :array, items: { type: :string }, description: "Enlaces públicos de sus empresas" },
      owner: { allOf: [ { "$ref" => "#/components/schemas/PlatformOwner" } ], nullable: true },
      owner_invitation: { allOf: [ { "$ref" => "#/components/schemas/PlatformOwnerInvitation" } ], nullable: true }
    },
    required: %i[id name status created_at companies_count branches_count slugs owner owner_invitation],
    additionalProperties: false
  },
  PlatformOwner: {
    type: :object,
    properties: { id: { type: :string, format: :uuid }, full_name: { type: :string }, email: { type: :string } },
    required: %i[id full_name email],
    additionalProperties: false
  },
  PlatformOwnerDetail: {
    type: :object,
    properties: {
      id: { type: :string, format: :uuid }, full_name: { type: :string }, email: { type: :string },
      accepted_at: { type: :string, format: "date-time", nullable: true, description: "null si no llegó a ser dueño por una invitación" },
      two_factor_enabled: { type: :boolean }
    },
    required: %i[id full_name email accepted_at two_factor_enabled],
    additionalProperties: false
  },
  PlatformOrganizationModule: {
    type: :object,
    properties: { key: { type: :string }, name: { type: :string }, enabled: { type: :boolean } },
    required: %i[key name enabled],
    additionalProperties: false
  },
  PlatformOrganizationCompany: {
    type: :object,
    properties: {
      id: { type: :string, format: :uuid }, name: { type: :string }, slug: { type: :string }, currency: { type: :string },
      status: { type: :string },
      modules: { type: :array, items: { "$ref" => "#/components/schemas/PlatformOrganizationModule" } },
      branches: { type: :array, items: { type: :object, properties: { id: { type: :string, format: :uuid }, name: { type: :string } },
                                         required: %i[id name], additionalProperties: false } }
    },
    required: %i[id name slug currency status modules branches],
    additionalProperties: false
  },
  PlatformOrganization: {
    type: :object,
    description: "Detalle de una organización para el operador",
    properties: {
      id: { type: :string, format: :uuid }, name: { type: :string }, legal_name: { type: :string, nullable: true },
      status: { type: :string, enum: %w[active suspended] }, created_at: { type: :string, format: "date-time" },
      provisioned_by: { type: :string, nullable: true, description: "Operador que la dio de alta; null si fue por consola" },
      owner: { allOf: [ { "$ref" => "#/components/schemas/PlatformOwnerDetail" } ], nullable: true },
      owner_invitation: { allOf: [ { "$ref" => "#/components/schemas/PlatformOwnerInvitation" } ], nullable: true },
      companies: { type: :array, items: { "$ref" => "#/components/schemas/PlatformOrganizationCompany" } }
    },
    required: %i[id name legal_name status created_at provisioned_by owner owner_invitation companies],
    additionalProperties: false
  },
  PlatformSlugAvailability: {
    type: :object,
    properties: {
      available: { type: :boolean },
      reason: { type: :string, enum: [ "taken", "reserved", "invalid", nil ], nullable: true },
      suggestions: { type: :array, items: { type: :string } }
    },
    required: %i[available reason suggestions],
    additionalProperties: false
  },
  PlatformMetricsPeriod: {
    type: :object, required: %w[key from to], additionalProperties: false,
    description: "Tramo cubierto, en fechas de calendario; sin negocios que mostrar, `from` y `to` son null",
    properties: {
      key: { type: :string, enum: %w[4_weeks 8_weeks since_signup] },
      from: { type: :string, format: :date, nullable: true }, to: { type: :string, format: :date, nullable: true }
    }
  },
  PlatformMetricsFigures: {
    type: :object, additionalProperties: false,
    required: %w[finished no_shows no_show_percent created created_per_day online online_percent reminded confirmed confirmed_percent team_per_day],
    properties: {
      finished: { type: :integer, description: "Citas atendidas o con ausencia" }, no_shows: { type: :integer },
      no_show_percent: { type: :integer, nullable: true }, created: { type: :integer, description: "Reservas originales por su fecha de creación" },
      created_per_day: { type: :number, nullable: true }, online: { type: :integer }, online_percent: { type: :integer, nullable: true },
      reminded: { type: :integer, description: "Citas con al menos un recordatorio enviado" }, confirmed: { type: :integer },
      confirmed_percent: { type: :integer, nullable: true },
      team_per_day: { type: :number, nullable: true, description: "Personas del equipo que usaron el panel, en promedio; null: sin dato" }
    }
  },
  PlatformMetricsWeek: {
    type: :object, additionalProperties: false,
    required: %w[from finished no_shows no_show_percent created created_per_day online online_percent reminded confirmed confirmed_percent team_per_day],
    properties: {
      from: { type: :string, format: :date, description: "Lunes de la semana" },
      finished: { type: :integer }, no_shows: { type: :integer }, no_show_percent: { type: :integer, nullable: true },
      created: { type: :integer }, created_per_day: { type: :number, nullable: true }, online: { type: :integer },
      online_percent: { type: :integer, nullable: true }, reminded: { type: :integer }, confirmed: { type: :integer },
      confirmed_percent: { type: :integer, nullable: true }, team_per_day: { type: :number, nullable: true }
    }
  },
  PlatformBusinessMetrics: {
    type: :object, additionalProperties: false,
    required: %w[id name created_at weeks_count baseline_no_show_percent totals comparison],
    properties: {
      id: { type: :string, format: :uuid }, name: { type: :string }, created_at: { type: :string, format: "date-time" },
      weeks_count: { type: :integer }, baseline_no_show_percent: { type: :integer, nullable: true },
      totals: { "$ref" => "#/components/schemas/PlatformMetricsFigures" },
      comparison: {
        type: :object, required: %w[result points], additionalProperties: false,
        properties: { result: { type: :string, enum: %w[few no_baseline lower higher same] }, points: { type: :integer, nullable: true } }
      }
    }
  },
  PlatformMetrics: {
    type: :object, required: %w[period overall organizations], additionalProperties: false,
    properties: {
      period: { "$ref" => "#/components/schemas/PlatformMetricsPeriod" },
      overall: {
        type: :object, additionalProperties: false,
        required: %w[improved comparable online created online_percent reminded confirmed confirmed_percent],
        properties: {
          improved: { type: :integer }, comparable: { type: :integer }, online: { type: :integer }, created: { type: :integer },
          online_percent: { type: :integer, nullable: true }, reminded: { type: :integer }, confirmed: { type: :integer },
          confirmed_percent: { type: :integer, nullable: true }
        }
      },
      organizations: { type: :array, items: { "$ref" => "#/components/schemas/PlatformBusinessMetrics" } }
    }
  },
  PlatformOrganizationMetrics: {
    type: :object, required: %w[period organization weeks], additionalProperties: false,
    properties: {
      period: { "$ref" => "#/components/schemas/PlatformMetricsPeriod" },
      organization: { "$ref" => "#/components/schemas/PlatformBusinessMetrics" },
      weeks: { type: :array, items: { "$ref" => "#/components/schemas/PlatformMetricsWeek" } }
    }
  },
  PlatformSupportGrant: {
    type: :object,
    description: "Acceso de soporte de un operador a una organización",
    properties: {
      id: { type: :string, format: :uuid }, operator: { type: :string }, reason: { type: :string },
      created_at: { type: :string, format: "date-time" }, expires_at: { type: :string, format: "date-time" },
      duration_minutes: { type: :integer, description: "Duración real: hasta que se revocó o hasta que vence" },
      status: { type: :string, enum: %w[active expired revoked] },
      screens_viewed: { type: :integer, description: "Pantallas distintas vistas" }, mine: { type: :boolean }
    },
    required: %i[id operator reason created_at expires_at duration_minutes status screens_viewed mine],
    additionalProperties: false
  },
  SupportSession: {
    type: :object,
    description: "Sesión de soporte de solo lectura en el panel",
    properties: {
      grant_id: { type: :string, format: :uuid, description: "Va en `X-Ceiba-Support-Grant` en cada petición" },
      organization: { type: :object, properties: { id: { type: :string, format: :uuid }, name: { type: :string } },
                      required: %i[id name], additionalProperties: false },
      reason: { type: :string }, expires_at: { type: :string, format: "date-time" },
      csrf_token: { type: :string }, backoffice_url: { type: :string }
    },
    required: %i[grant_id organization reason expires_at csrf_token backoffice_url],
    additionalProperties: false
  }
)
