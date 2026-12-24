# OpenAPI schemas of the access pack (loaded by spec/swagger_helper.rb).
nullable_uuid = { type: :string, format: :uuid, nullable: true }
role_keys = %w[org_owner org_admin company_manager branch_manager receptionist professional]

api_key_properties = {
  id: { type: :string, format: :uuid }, name: { type: :string },
  prefix: { type: :string, description: "Lo que se ve de la clave: `cb_live_` y sus primeros 8 caracteres" },
  scopes: { type: :array, items: { type: :string, enum: %w[read:appointments write:appointments] } },
  created_at: { type: :string, format: "date-time" }, created_by_name: { type: :string },
  last_used_at: { type: :string, format: "date-time", nullable: true },
  expires_at: { type: :string, format: "date-time", nullable: true, description: "Solo la tiene una clave rotada: cuándo deja de funcionar" },
  rotatable: { type: :boolean }
}

OpenapiComponents.register(
  ApiKey: {
    type: :object, additionalProperties: false, description: "Clave de API activa. Nunca incluye el token ni su huella",
    properties: api_key_properties, required: api_key_properties.keys
  },
  ApiKeyCreated: {
    type: :object, additionalProperties: false, description: "La clave recién emitida. El token se muestra solo esta vez",
    properties: api_key_properties.merge(token: { type: :string }), required: api_key_properties.keys + %i[token]
  },
  Invitation: {
    type: :object, additionalProperties: false,
    description: "Invitación a un rol de la organización. Nunca incluye el token",
    properties: {
      id: { type: :string, format: :uuid }, email: { type: :string }, full_name: { type: :string },
      role_key: { type: :string, enum: role_keys }, scope_level: { type: :string, enum: %w[organization company branch] },
      company_id: nullable_uuid, branch_id: nullable_uuid,
      status: { type: :string, enum: %w[pending expired accepted revoked] }, expires_at: { type: :string, format: "date-time" }
    },
    required: %i[id email full_name role_key scope_level company_id branch_id status expires_at]
  },
  InvitationDetails: {
    type: :object, additionalProperties: false,
    description: "Lo que muestra la página de una invitación antes de aceptarla",
    properties: {
      organization_name: { type: :string }, role_key: { type: :string, enum: role_keys },
      company_name: { type: :string, nullable: true }, branch_name: { type: :string, nullable: true },
      invited_by: { type: :string, nullable: true }, email: { type: :string }, full_name: { type: :string },
      expires_at: { type: :string, format: "date-time" }, account_exists: { type: :boolean }
    },
    required: %i[organization_name role_key company_name branch_name invited_by email full_name expires_at account_exists]
  },
  InvitationAcceptance: {
    type: :object, additionalProperties: false,
    properties: {
      status: { type: :string, enum: %w[accepted totp_required], description: "`totp_required`: el dueño debe activar el 2FA" },
      organization_id: { type: :string, format: :uuid },
      csrf_token: { type: :string, description: "El de la sesión con la que sigue" }
    },
    required: %i[status organization_id csrf_token]
  },
  TeamMembership: {
    type: :object, additionalProperties: false,
    properties: {
      id: { type: :string, format: :uuid }, role_key: { type: :string, enum: role_keys },
      scope_level: { type: :string, enum: %w[organization company branch] }, company_id: nullable_uuid, branch_id: nullable_uuid
    },
    required: %i[id role_key scope_level company_id branch_id]
  },
  Team: {
    type: :object, additionalProperties: false,
    description: "El equipo al alcance de quien mira. En soporte los correos salen enmascarados y no se ofrece nada",
    properties: {
      members: { type: :array, items: {
        type: :object, additionalProperties: false, required: %i[user_id full_name email two_factor_enabled two_factor_required memberships],
        properties: {
          user_id: { type: :string, format: :uuid }, full_name: { type: :string }, email: { type: :string },
          two_factor_enabled: { type: :boolean },
          two_factor_required: { type: :boolean, description: "Algún rol suyo en esta organización la exige" },
          memberships: { type: :array, items: {
            type: :object, additionalProperties: false,
            required: %i[id role_key scope_level company_id branch_id company_name branch_name manageable],
            properties: {
              id: { type: :string, format: :uuid }, role_key: { type: :string, enum: role_keys },
              scope_level: { type: :string, enum: %w[organization company branch] }, company_id: nullable_uuid, branch_id: nullable_uuid,
              company_name: { type: :string, nullable: true }, branch_name: { type: :string, nullable: true },
              manageable: { type: :boolean }
            }
          } }
        }
      } },
      invitations: { type: :array, items: {
        type: :object, additionalProperties: false,
        required: %i[id email full_name role_key scope_level company_id branch_id status expires_at company_name branch_name manageable],
        properties: {
          id: { type: :string, format: :uuid }, email: { type: :string }, full_name: { type: :string },
          role_key: { type: :string, enum: role_keys }, scope_level: { type: :string, enum: %w[organization company branch] },
          company_id: nullable_uuid, branch_id: nullable_uuid, status: { type: :string, enum: %w[pending expired lapsed], description: "`lapsed`: quien invitó ya no puede dar ese rol" },
          expires_at: { type: :string, format: "date-time" }, company_name: { type: :string, nullable: true },
          branch_name: { type: :string, nullable: true }, manageable: { type: :boolean }
        }
      } },
      grantable: { type: :array, description: "Dónde puede dar algún rol quien mira", items: {
        type: :object, additionalProperties: false, required: %i[company_id company_name branch_id branch_name role_keys],
        properties: {
          company_id: nullable_uuid, company_name: { type: :string, nullable: true }, branch_id: nullable_uuid,
          branch_name: { type: :string, nullable: true }, role_keys: { type: :array, items: { type: :string, enum: role_keys } }
        }
      } }
    },
    required: %i[members invitations grantable]
  },
  TotpEnrollment: {
    type: :object, additionalProperties: false,
    description: "Con `enabled: true` la cuenta ya tiene 2FA y solo confirma un código; el resto llega una sola vez",
    properties: {
      enabled: { type: :boolean }, qr_svg: { type: :string }, secret_key: { type: :string },
      backup_codes: { type: :array, items: { type: :string } }
    },
    required: %i[enabled]
  }
)
