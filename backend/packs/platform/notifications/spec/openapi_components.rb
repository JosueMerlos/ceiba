# OpenAPI schemas of the notifications pack.
OpenapiComponents.register(
  Consent: {
    type: :object,
    description: "Consentimiento de un cliente para una finalidad y un canal (Ley 787). Revocar llena `revoked_at`; volver a otorgar crea " \
                 "otro registro, así que la lista es el historial. La evidencia (actor, IP) no sale por la API.",
    properties: {
      id: { type: :string, format: :uuid },
      purpose: { type: :string, enum: %w[appointment_reminders] },
      channel: { type: :string, enum: %w[email whatsapp] },
      source: { type: :string, enum: %w[public_booking staff_entry import whatsapp_reply self_service] },
      notice_version: { type: :string, description: "Versión del aviso de privacidad aceptado", example: "draft-1" },
      granted_at: { type: :string, format: "date-time", description: "UTC" },
      revoked_at: { type: :string, format: "date-time", nullable: true, description: "UTC; null si está vigente" },
      revoke_source: { type: :string, nullable: true, enum: [ "public_booking", "staff_entry", "import", "whatsapp_reply", "self_service", "archive", nil ] }
    },
    required: %i[id purpose channel source notice_version granted_at revoked_at revoke_source],
    additionalProperties: false
  },
  ConsentInput: {
    type: :object,
    description: "Registro, desde el panel, de un consentimiento que el cliente dio al negocio",
    properties: {
      purpose: { type: :string, enum: %w[appointment_reminders] },
      channel: { type: :string, enum: %w[email whatsapp] }
    },
    required: %i[purpose channel],
    additionalProperties: false
  }
)
