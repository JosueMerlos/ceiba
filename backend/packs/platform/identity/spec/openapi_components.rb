# OpenAPI schemas of the identity pack (loaded by spec/swagger_helper.rb).
OpenapiComponents.register(
  User: {
    type: :object,
    description: "Persona autenticada. Global: no pertenece a una organización (ADR-0028)",
    properties: {
      id: { type: :string, format: :uuid },
      email: { type: :string, format: :email, description: "Normalizado: minúsculas y sin espacios" },
      full_name: { type: :string }
    },
    required: %i[id email full_name],
    additionalProperties: false
  },
  PendingSignIn: {
    type: :object,
    description: "La contraseña fue correcta y falta el segundo factor. No es una sesión: solo sirve para terminar o abandonar el ingreso",
    properties: {
      step: { type: :string, enum: %w[verify enroll], description: "`verify` pide un código; `enroll` hay que activarlo primero" },
      csrf_token: { type: :string },
      expires_at: { type: :string, format: "date-time" }
    },
    required: %i[step csrf_token expires_at],
    additionalProperties: false
  },
  AuthSession: {
    type: :object,
    description: "Sesión del panel: quién es y el token CSRF que debe enviar en `X-CSRF-Token` en toda mutación",
    properties: {
      user: { "$ref" => "#/components/schemas/User" },
      csrf_token: { type: :string, description: "Ligado a esta sesión; cambia cuando la sesión rota (login). Se guarda en memoria, no en almacenamiento persistente" },
      expires_at: { type: :string, format: "date-time", description: "Caducidad ABSOLUTA de la sesión (UTC); la inactividad de 12 h es aparte" }
    },
    required: %i[user csrf_token expires_at],
    additionalProperties: false
  }
)
