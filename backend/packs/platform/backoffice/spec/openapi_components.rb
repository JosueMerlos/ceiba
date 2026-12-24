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
  }
)
