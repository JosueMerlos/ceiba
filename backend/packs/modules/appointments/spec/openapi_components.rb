# OpenAPI schemas of the appointments pack.
OpenapiComponents.register(
  UpcomingAppointmentsProblem: {
    type: :object,
    description: "422 `appointments.has_upcoming_appointments`: un profesional o recurso con citas por delante (agendadas o confirmadas que " \
                 "aún no terminan, también la que ya empezó sin check-in) no se archiva. `details` dice cuántas, cuándo y dónde es la próxima; nunca datos de los clientes.",
    properties: OpenapiComponents::PROBLEM_FIELDS.merge(
      details: {
        type: :object,
        properties: {
          upcoming_count: { type: :integer, minimum: 1, description: "Citas por delante, en todas las sucursales" },
          next_starts_at: { type: :string, format: "date-time", description: "Inicio de la próxima, en UTC; puede haber pasado si ya empezó" },
          next_branch_id: { type: :string, format: :uuid, description: "Sucursal de la próxima" }
        },
        required: %i[upcoming_count next_starts_at next_branch_id], additionalProperties: false
      }
    ),
    required: %i[type title status code instance request_id details], additionalProperties: false
  },
  Service: {
    type: :object,
    description: "Servicio del catálogo de una empresa. El precio es un entero en unidades menores (`price_minor`) en la moneda de la empresa.",
    properties: {
      id: { type: :string, format: :uuid },
      name: { type: :string },
      duration_minutes: { type: :integer, minimum: 1, maximum: 1440 },
      buffer_before_minutes: { type: :integer, minimum: 0, maximum: 1440 },
      buffer_after_minutes: { type: :integer, minimum: 0, maximum: 1440 },
      price_minor: { type: :integer, format: :int64, minimum: 0, maximum: 9_007_199_254_740_991, description: "Precio en unidades menores (centavos)", example: 20_000 },
      currency: { type: :string, enum: %w[NIO USD], description: "Siempre la moneda de la empresa" },
      active: { type: :boolean },
      position: { type: :integer, minimum: 0, description: "Orden en el catálogo (menor primero)" },
      category: { type: :string, nullable: true, maxLength: 60, description: "Grupo del catálogo, texto libre; null si no tiene" },
      archived_at: { type: :string, format: "date-time", nullable: true, description: "UTC; null si no está archivado" },
      created_at: { type: :string, format: "date-time", description: "UTC" },
      updated_at: { type: :string, format: "date-time", description: "UTC" }
    },
    required: %i[id name duration_minutes buffer_before_minutes buffer_after_minutes price_minor currency active position category archived_at created_at updated_at],
    additionalProperties: false
  },
  ServiceInput: {
    type: :object,
    description: "Alta de un servicio. Sin `currency` toma la de la empresa; si se envía debe ser la de la empresa (si no, 422).",
    properties: {
      name: { type: :string, maxLength: 200 },
      duration_minutes: { type: :integer, minimum: 1, maximum: 1440 },
      buffer_before_minutes: { type: :integer, minimum: 0, maximum: 1440, default: 0 },
      buffer_after_minutes: { type: :integer, minimum: 0, maximum: 1440, default: 0 },
      price_minor: { type: :integer, format: :int64, minimum: 0, maximum: 9_007_199_254_740_991, example: 20_000 },
      currency: { type: :string, enum: %w[NIO USD] },
      active: { type: :boolean, default: true },
      position: { type: :integer, minimum: 0, default: 0 },
      category: { type: :string, nullable: true, maxLength: 60, description: "Se recorta; en blanco o null queda sin categoría" }
    },
    required: %i[name duration_minutes price_minor],
    additionalProperties: false
  },
  ServicePatch: {
    type: :object,
    description: "Edición parcial de un servicio: solo cambian los campos enviados",
    properties: {
      name: { type: :string, maxLength: 200 },
      duration_minutes: { type: :integer, minimum: 1, maximum: 1440 },
      buffer_before_minutes: { type: :integer, minimum: 0, maximum: 1440 },
      buffer_after_minutes: { type: :integer, minimum: 0, maximum: 1440 },
      price_minor: { type: :integer, format: :int64, minimum: 0, maximum: 9_007_199_254_740_991 },
      currency: { type: :string, enum: %w[NIO USD] },
      active: { type: :boolean },
      position: { type: :integer, minimum: 0 },
      category: { type: :string, nullable: true, maxLength: 60, description: "Se recorta; en blanco o null queda sin categoría" }
    },
    additionalProperties: false
  },
  ServiceOverride: {
    type: :object,
    description: "Duración y/o precio propios de una sucursal para un servicio. Un valor null significa que la sucursal usa el del servicio.",
    properties: {
      id: { type: :string, format: :uuid },
      branch_id: { type: :string, format: :uuid },
      service_id: { type: :string, format: :uuid },
      duration_minutes: { type: :integer, nullable: true, minimum: 1, maximum: 1440 },
      price_minor: { type: :integer, format: :int64, nullable: true, minimum: 0 },
      currency: { type: :string, enum: %w[NIO USD], description: "La del servicio: el override no tiene moneda propia" },
      created_at: { type: :string, format: "date-time", description: "UTC" },
      updated_at: { type: :string, format: "date-time", description: "UTC" }
    },
    required: %i[id branch_id service_id duration_minutes price_minor currency created_at updated_at],
    additionalProperties: false
  },
  ServiceOverrideInput: {
    type: :object,
    description: "Cambio de un override. Cambia SOLO los campos enviados; lo que no viene se conserva. Un `null` explícito quita ese valor. " \
                 "El resultado debe tener al menos uno de los dos (para quitarlo todo, `DELETE`).",
    properties: {
      duration_minutes: { type: :integer, nullable: true, minimum: 1, maximum: 1440 },
      price_minor: { type: :integer, format: :int64, nullable: true, minimum: 0 }
    },
    additionalProperties: false
  },
  Professional: {
    type: :object,
    description: "Profesional de una empresa. Una misma persona (`user_id`) puede tener un registro en cada empresa del grupo, con su propio horario. " \
                 "No trae datos de la persona vinculada: solo su identificador.",
    properties: {
      id: { type: :string, format: :uuid },
      display_name: { type: :string, maxLength: 120 },
      user_id: { type: :string, format: :uuid, nullable: true, description: "Persona vinculada; null si el profesional no tiene usuario" },
      active: { type: :boolean },
      archived_at: { type: :string, format: "date-time", nullable: true, description: "UTC; null si no está archivado" },
      branch_ids: { type: :array, items: { type: :string, format: :uuid }, description: "Sucursales de la empresa donde está asignado" },
      service_ids: { type: :array, items: { type: :string, format: :uuid }, description: "Servicios que presta" },
      created_at: { type: :string, format: "date-time", description: "UTC" },
      updated_at: { type: :string, format: "date-time", description: "UTC" }
    },
    required: %i[id display_name user_id active archived_at branch_ids service_ids created_at updated_at],
    additionalProperties: false
  },
  ProfessionalDetail: {
    type: :object,
    description: "Ficha de un profesional: los campos de `Professional` más su contacto. `phone` y `email` vienen siempre, en null si no " \
                 "tiene o si quien lee no gestiona los profesionales de la empresa (`appointments.professional.manage`).",
    properties: {
      id: { type: :string, format: :uuid },
      display_name: { type: :string, maxLength: 120 },
      user_id: { type: :string, format: :uuid, nullable: true, description: "Persona vinculada; null si el profesional no tiene usuario" },
      active: { type: :boolean },
      archived_at: { type: :string, format: "date-time", nullable: true, description: "UTC; null si no está archivado" },
      branch_ids: { type: :array, items: { type: :string, format: :uuid }, description: "Sucursales de la empresa donde está asignado" },
      service_ids: { type: :array, items: { type: :string, format: :uuid }, description: "Servicios que presta" },
      phone: { type: :string, nullable: true, description: "Teléfono en E.164", example: "+50588881234" },
      email: { type: :string, nullable: true, format: :email },
      created_at: { type: :string, format: "date-time", description: "UTC" },
      updated_at: { type: :string, format: "date-time", description: "UTC" }
    },
    required: %i[id display_name user_id active archived_at branch_ids service_ids phone email created_at updated_at],
    additionalProperties: false
  },
  ProfessionalInput: {
    type: :object,
    description: "Alta de un profesional. `user_id` debe tener una membresía en la organización y no estar ya vinculado a otro profesional de la empresa.",
    properties: {
      display_name: { type: :string, minLength: 1, maxLength: 120 },
      user_id: { type: :string, format: :uuid, nullable: true },
      active: { type: :boolean, default: true },
      phone: { type: :string, nullable: true, description: "En cualquier formato; se guarda en E.164 con el país de la organización. En blanco o null lo quita" },
      email: { type: :string, nullable: true, maxLength: 254, description: "Se recorta y se guarda en minúsculas. En blanco o null lo quita" }
    },
    required: %i[display_name],
    additionalProperties: false
  },
  ProfessionalPatch: {
    type: :object,
    description: "Edición parcial de un profesional: solo cambian los campos enviados; `user_id: null` desvincula a la persona",
    properties: {
      display_name: { type: :string, minLength: 1, maxLength: 120 },
      user_id: { type: :string, format: :uuid, nullable: true },
      active: { type: :boolean },
      phone: { type: :string, nullable: true, description: "En cualquier formato; se guarda en E.164 con el país de la organización. En blanco o null lo quita" },
      email: { type: :string, nullable: true, maxLength: 254, description: "Se recorta y se guarda en minúsculas. En blanco o null lo quita" }
    },
    additionalProperties: false
  },
  ProfessionalServicesInput: {
    type: :object,
    description: "El conjunto completo de servicios que presta el profesional; lo que no viene se quita",
    properties: {
      service_ids: { type: :array, items: { type: :string, format: :uuid }, uniqueItems: true }
    },
    required: %i[service_ids],
    additionalProperties: false
  },
  Resource: {
    type: :object,
    description: "Recurso físico de una sucursal (sillón, sala, equipo).",
    properties: {
      id: { type: :string, format: :uuid },
      branch_id: { type: :string, format: :uuid },
      name: { type: :string, maxLength: 120 },
      kind: { type: :string, enum: %w[chair room equipment] },
      active: { type: :boolean },
      archived_at: { type: :string, format: "date-time", nullable: true, description: "UTC; null si no está archivado" },
      created_at: { type: :string, format: "date-time", description: "UTC" },
      updated_at: { type: :string, format: "date-time", description: "UTC" }
    },
    required: %i[id branch_id name kind active archived_at created_at updated_at],
    additionalProperties: false
  },
  ResourceInput: {
    type: :object,
    description: "Alta de un recurso en la sucursal de la ruta.",
    properties: {
      name: { type: :string, minLength: 1, maxLength: 120 },
      kind: { type: :string, enum: %w[chair room equipment] },
      active: { type: :boolean, default: true }
    },
    required: %i[name kind],
    additionalProperties: false
  },
  ResourcePatch: {
    type: :object,
    description: "Edición parcial de un recurso: solo cambian los campos enviados",
    properties: {
      name: { type: :string, minLength: 1, maxLength: 120 },
      kind: { type: :string, enum: %w[chair room equipment] },
      active: { type: :boolean }
    },
    additionalProperties: false
  },
  ServiceResourceRequirements: {
    type: :object,
    description: "Los tipos de recurso que necesita un servicio: el hueco de agenda exige un recurso compatible de cada tipo en la sucursal.",
    properties: {
      service_id: { type: :string, format: :uuid },
      kinds: { type: :array, items: { type: :string, enum: %w[chair room equipment] }, uniqueItems: true }
    },
    required: %i[service_id kinds],
    additionalProperties: false
  },
  ServiceResourceRequirementsInput: {
    type: :object,
    description: "El conjunto completo de tipos de recurso que necesita el servicio; lo que no viene se quita",
    properties: {
      kinds: { type: :array, items: { type: :string, enum: %w[chair room equipment] }, uniqueItems: true }
    },
    required: %i[kinds],
    additionalProperties: false
  },
  WeeklyScheduleSlot: {
    type: :object,
    description: "Una franja semanal en hora LOCAL de la sucursal (sin zona; la zona es de la sucursal).",
    properties: {
      id: { type: :string, format: :uuid },
      weekday: { type: :integer, minimum: 0, maximum: 6, description: "0 = domingo, como `Date#wday`" },
      starts_at_local: { type: :string, pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$", example: "09:00" },
      ends_at_local: { type: :string, pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$", example: "13:00" }
    },
    required: %i[id weekday starts_at_local ends_at_local],
    additionalProperties: false
  },
  ScheduleSpan: {
    type: :object,
    description: "Un tramo semanal calculado (no es una fila guardada) en hora LOCAL de la sucursal.",
    properties: {
      weekday: { type: :integer, minimum: 0, maximum: 6, description: "0 = domingo, como `Date#wday`" },
      starts_at_local: { type: :string, pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$", example: "09:00" },
      ends_at_local: { type: :string, pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$", example: "13:00" }
    },
    required: %i[weekday starts_at_local ends_at_local],
    additionalProperties: false
  },
  ProfessionalSchedule: {
    type: :object,
    description: "El horario declarado del profesional en la sucursal (`data`) y, en `meta`, cómo lo recorta la sucursal: `effective` es lo que " \
                 "la sucursal cubre y `branch_closed`, lo que la sucursal mantiene cerrado. No expone el resto del horario de la sucursal.",
    properties: {
      data: { type: :array, items: { "$ref" => "#/components/schemas/WeeklyScheduleSlot" } },
      meta: {
        type: :object,
        properties: {
          effective: { type: :array, items: { "$ref" => "#/components/schemas/ScheduleSpan" } },
          branch_closed: { type: :array, items: { "$ref" => "#/components/schemas/ScheduleSpan" } }
        },
        required: %i[effective branch_closed],
        additionalProperties: false
      }
    },
    required: %i[data meta],
    additionalProperties: false
  },
  WeeklyScheduleInput: {
    type: :object,
    description: "El horario completo del dueño en la sucursal: reemplaza todas sus franjas. Horas `HH:MM` (minutos enteros), inicio antes que fin, sin cruzar la medianoche.",
    properties: {
      slots: {
        type: :array, maxItems: 100,
        items: {
          type: :object,
          properties: {
            weekday: { type: :integer, minimum: 0, maximum: 6 },
            starts_at_local: { type: :string, example: "09:00" },
            ends_at_local: { type: :string, example: "13:00" }
          },
          required: %i[weekday starts_at_local ends_at_local],
          additionalProperties: false
        }
      }
    },
    required: %i[slots],
    additionalProperties: false
  },
  TimeOff: {
    type: :object,
    description: "Ausencia de un profesional o de un recurso (exactamente uno de `professional_id` y `resource_id`).",
    properties: {
      id: { type: :string, format: :uuid },
      professional_id: { type: :string, format: :uuid, nullable: true },
      resource_id: { type: :string, format: :uuid, nullable: true },
      starts_at: { type: :string, format: "date-time", description: "UTC" },
      ends_at: { type: :string, format: "date-time", description: "UTC" },
      reason: { type: :string, maxLength: 200, nullable: true, description: "Texto libre opcional; sin datos de salud" },
      created_at: { type: :string, format: "date-time", description: "UTC" }
    },
    required: %i[id professional_id resource_id starts_at ends_at reason created_at],
    additionalProperties: false
  },
  TimeOffInput: {
    type: :object,
    description: "Alta de una ausencia: `starts_at` antes que `ends_at`, hasta 366 días. El dueño es el de la ruta.",
    properties: {
      starts_at: { type: :string, format: "date-time" },
      ends_at: { type: :string, format: "date-time" },
      reason: { type: :string, maxLength: 200, nullable: true, description: "Texto libre opcional; sin datos de salud. No se registra en logs ni en la auditoría" }
    },
    required: %i[starts_at ends_at],
    additionalProperties: false
  },
  AvailabilitySlot: {
    type: :object,
    description: "Un inicio posible para los servicios y su fin (inicio + duración efectiva total). Instantes UTC. `professional_id` es quien atiende " \
                  "(el asignado si se pidió `any`) y `resource_id` el recurso reservado, o nulo si los servicios no piden recurso.",
    properties: {
      starts_at: { type: :string, format: "date-time", description: "UTC" },
      ends_at: { type: :string, format: "date-time", description: "UTC" },
      professional_id: { type: :string, format: :uuid },
      resource_id: { type: :string, format: :uuid, nullable: true }
    },
    required: %i[starts_at ends_at professional_id resource_id],
    additionalProperties: false
  },
  PublicBookingPage: {
    type: :object,
    description: "La página pública de reserva de una empresa. Con `company.booking_enabled = false` trae la empresa y sus sucursales (para llamar) " \
                 "y listas vacías de servicios y profesionales.",
    properties: {
      company: {
        type: :object,
        properties: {
          name: { type: :string }, slug: { type: :string }, currency: { type: :string, enum: %w[NIO USD] }, booking_enabled: { type: :boolean }
        },
        required: %i[name slug currency booking_enabled], additionalProperties: false
      },
      branding: { "$ref" => "#/components/schemas/Branding" },
      branches: {
        type: :array,
        items: {
          type: :object,
          properties: {
            id: { type: :string, format: :uuid }, name: { type: :string }, address: { type: :string, nullable: true },
            phone_e164: { type: :string, nullable: true }, time_zone: { type: :string },
            weekly_hours: {
              type: :array, description: "Horario semanal de la sucursal (hora local); un día sin franjas está cerrado",
              items: {
                type: :object,
                properties: { weekday: { type: :integer, minimum: 0, maximum: 6, description: "0 = domingo" }, opens_at: { type: :string, example: "08:00" },
                              closes_at: { type: :string, example: "18:00" } },
                required: %i[weekday opens_at closes_at], additionalProperties: false
              }
            },
            service_overrides: {
              type: :array, description: "Duración y precio propios de la sucursal; null = el del servicio",
              items: {
                type: :object,
                properties: { service_id: { type: :string, format: :uuid }, duration_minutes: { type: :integer, nullable: true },
                              price_minor: { type: :integer, format: :int64, nullable: true } },
                required: %i[service_id duration_minutes price_minor], additionalProperties: false
              }
            }
          },
          required: %i[id name address phone_e164 time_zone weekly_hours service_overrides], additionalProperties: false
        }
      },
      services: {
        type: :array,
        items: {
          type: :object,
          properties: {
            id: { type: :string, format: :uuid }, name: { type: :string }, category: { type: :string, nullable: true },
            duration_minutes: { type: :integer }, price_minor: { type: :integer, format: :int64, minimum: 0 }
          },
          required: %i[id name category duration_minutes price_minor], additionalProperties: false
        }
      },
      professionals: {
        type: :array,
        items: {
          type: :object,
          properties: {
            id: { type: :string, format: :uuid }, display_name: { type: :string },
            service_ids: { type: :array, items: { type: :string, format: :uuid } }, branch_ids: { type: :array, items: { type: :string, format: :uuid } }
          },
          required: %i[id display_name service_ids branch_ids], additionalProperties: false
        }
      }
    },
    required: %i[company branding branches services professionals],
    additionalProperties: false
  },
  PublicAppointmentInput: {
    type: :object,
    description: "Reserva desde la página pública. `professional_id` es el profesional concreto del hueco elegido (también con «Cualquiera»). " \
                 "`customer.phone` es el número nacional (8 dígitos en Nicaragua). `reminders` es el consentimiento para recordatorios por canal: " \
                 "nunca marcado por defecto; `email` solo con un correo escrito (si no, 422 `reminders.email` `email_required`). Cada canal marcado " \
                 "queda como consentimiento con origen `public_booking`, la IP y el navegador; el de correo, solo si el cliente no tenía otro correo. Nunca vuelve a otorgar un canal " \
                 "que el cliente o el staff retiraron.",
    properties: {
      branch_id: { type: :string, format: :uuid },
      service_ids: { type: :array, items: { type: :string, format: :uuid }, minItems: 1, maxItems: 5, description: "En el orden en que se harán" },
      professional_id: { type: :string, format: :uuid },
      starts_at: { type: :string, format: "date-time", description: "Inicio del hueco elegido, con desplazamiento" },
      customer: {
        type: :object,
        properties: {
          full_name: { type: :string, minLength: 2, maxLength: 120 },
          phone: { type: :string, example: "88772210" },
          email: { type: :string, nullable: true, maxLength: 254 }
        },
        required: %i[full_name phone],
        additionalProperties: false
      },
      notes: { type: :string, nullable: true, maxLength: 500, description: "Nota para el negocio" },
      reminders: {
        type: :object,
        properties: { whatsapp: { type: :boolean, default: false }, email: { type: :boolean, default: false } },
        additionalProperties: false
      }
    },
    required: %i[branch_id service_ids professional_id starts_at customer],
    additionalProperties: false
  },
  PublicAppointment: {
    type: :object,
    description: "La cita reservada desde la página pública. Nunca incluye datos del cliente.",
    properties: {
      id: { type: :string, format: :uuid },
      starts_at: { type: :string, format: "date-time", description: "UTC" },
      ends_at: { type: :string, format: "date-time", description: "UTC" },
      branch: {
        type: :object,
        properties: { id: { type: :string, format: :uuid }, name: { type: :string }, address: { type: :string, nullable: true } },
        required: %i[id name address], additionalProperties: false
      },
      professional: {
        type: :object,
        properties: { id: { type: :string, format: :uuid }, display_name: { type: :string } },
        required: %i[id display_name], additionalProperties: false
      },
      services: {
        type: :array,
        items: {
          type: :object,
          properties: {
            id: { type: :string, format: :uuid }, name: { type: :string }, duration_minutes: { type: :integer },
            price_minor: { type: :integer, format: :int64, minimum: 0 }
          },
          required: %i[id name duration_minutes price_minor], additionalProperties: false
        }
      },
      total: { "$ref" => "#/components/schemas/AvailabilityPrice" }
    },
    required: %i[id starts_at ends_at branch professional services total],
    additionalProperties: false
  },
  ManagedAppointment: {
    type: :object,
    description: "La cita del enlace firmado, como la ve su cliente. Del cliente solo sale una pista enmascarada del teléfono, y solo con un " \
                 "enlace enviado a su propio canal.",
    properties: {
      id: { type: :string, format: :uuid },
      status: { type: :string, enum: %w[scheduled confirmed checked_in completed no_show cancelled rescheduled] },
      starts_at: { type: :string, format: "date-time", description: "UTC" },
      ends_at: { type: :string, format: "date-time", description: "UTC" },
      branch: {
        type: :object,
        properties: {
          id: { type: :string, format: :uuid }, name: { type: :string }, address: { type: :string, nullable: true },
          phone_e164: { type: :string, nullable: true }, time_zone: { type: :string }
        },
        required: %i[id name address phone_e164 time_zone], additionalProperties: false
      },
      professional: {
        type: :object,
        properties: { id: { type: :string, format: :uuid }, display_name: { type: :string } },
        required: %i[id display_name], additionalProperties: false
      },
      services: {
        type: :array,
        items: {
          type: :object,
          properties: {
            id: { type: :string, format: :uuid }, name: { type: :string }, duration_minutes: { type: :integer },
            price_minor: { type: :integer, format: :int64, minimum: 0 }
          },
          required: %i[id name duration_minutes price_minor], additionalProperties: false
        }
      },
      total: { "$ref" => "#/components/schemas/AvailabilityPrice" },
      cancellation_window_hours: { type: :integer, minimum: 0, description: "Horas antes del inicio hasta las que el cliente puede cambiar o cancelar" },
      changeable_until: { type: :string, format: "date-time", description: "UTC; hasta cuándo el cliente puede cambiar o cancelar" },
      can_cancel: { type: :boolean },
      can_reschedule: { type: :boolean, description: "Además de la ventana, exige la reserva pública abierta en la sucursal" },
      reminders: { allOf: [ { "$ref" => "#/components/schemas/ManagedReminders" } ], nullable: true,
                   description: "Nulo con el enlace de la respuesta de la reserva: solo un enlace enviado al cliente muestra y cambia sus recordatorios" }
    },
    required: %i[id status starts_at ends_at branch professional services total cancellation_window_hours changeable_until can_cancel can_reschedule
                 reminders],
    additionalProperties: false
  },
  ManagedReminders: {
    type: :object,
    description: "Los recordatorios del cliente por canal. El correo solo aparece si el cliente tiene correo.",
    properties: {
      phone: { type: :string, description: "Teléfono enmascarado: código de país y 4 últimos dígitos", example: "+505 •••• 2210" },
      offsets_minutes: { type: :array, items: { type: :integer }, description: "Minutos antes de la cita en que se envían" },
      channels: {
        type: :array,
        items: {
          type: :object, properties: { channel: { type: :string, enum: %w[whatsapp email] }, enabled: { type: :boolean } },
          required: %i[channel enabled], additionalProperties: false
        }
      }
    },
    required: %i[phone offsets_minutes channels],
    additionalProperties: false
  },
  ManagedRescheduleInput: {
    type: :object,
    properties: {
      starts_at: { type: :string, format: "date-time", description: "Inicio elegido, de la disponibilidad del enlace" },
      professional_id: { type: :string, format: :uuid, description: "El profesional de la cita, o el del hueco elegido con «cualquiera»" }
    },
    required: %i[starts_at professional_id],
    additionalProperties: false
  },
  AvailabilityPrice: {
    type: :object,
    description: "Precio total de los servicios pedidos en la sucursal (con sus overrides): entero en unidades menores y moneda.",
    properties: {
      amount_minor: { type: :integer, format: :int64, minimum: 0, example: 25_000 },
      currency: { type: :string, enum: %w[NIO USD], example: "NIO" }
    },
    required: %i[amount_minor currency],
    additionalProperties: false
  },
  AppointmentService: {
    type: :object,
    description: "Un servicio de la cita tal como se reservó: duración y precio son una copia, un cambio posterior del catálogo no la reescribe.",
    properties: {
      service_id: { type: :string, format: :uuid },
      position: { type: :integer, minimum: 0, description: "Orden en la secuencia (0 es el primero)" },
      duration_minutes: { type: :integer, minimum: 1 },
      price_minor: { type: :integer, format: :int64, minimum: 0, description: "Precio congelado en unidades menores" },
      currency: { type: :string, enum: %w[NIO USD] }
    },
    required: %i[service_id position duration_minutes price_minor currency],
    additionalProperties: false
  },
  Appointment: {
    type: :object,
    description: "Una cita reservada. Del cliente solo va su `id`: nunca nombre, teléfono ni correo. `total_price_minor` es la suma de los servicios congelados.",
    properties: {
      id: { type: :string, format: :uuid },
      branch_id: { type: :string, format: :uuid },
      professional_id: { type: :string, format: :uuid },
      resource_id: { type: :string, format: :uuid, nullable: true, description: "El recurso que asignó el motor; null si los servicios no exigen uno" },
      customer_id: { type: :string, format: :uuid },
      starts_at: { type: :string, format: "date-time", description: "UTC" },
      ends_at: { type: :string, format: "date-time", description: "UTC" },
      status: { type: :string, enum: %w[scheduled confirmed checked_in completed cancelled rescheduled no_show] },
      source: { type: :string, enum: %w[panel public_booking] },
      lock_version: { type: :integer, minimum: 0 },
      services: { type: :array, items: { "$ref" => "#/components/schemas/AppointmentService" } },
      total_price_minor: { type: :integer, format: :int64, minimum: 0 },
      currency: { type: :string, enum: %w[NIO USD] },
      rescheduled_from_id: { type: :string, format: :uuid, nullable: true, description: "La cita que esta reprogramó; null si no viene de una reprogramación" },
      cancelled_by: { type: :string, enum: Appointments::Appointment::CANCELLED_BY + [ nil ], nullable: true, description: "Quién canceló; null si no está cancelada" },
      cancellation_reason: { type: :string, enum: Appointments::Appointment::CANCELLATION_REASONS + [ nil ], nullable: true, description: "Motivo de la cancelación como código; null si no está cancelada" }
    },
    required: %i[id branch_id professional_id resource_id customer_id starts_at ends_at status source lock_version services total_price_minor currency
                 rescheduled_from_id cancelled_by cancellation_reason],
    additionalProperties: false
  },
  AgendaAppointment: {
    type: :object,
    description: "Una cita del listado de la agenda: lo mismo que `Appointment` más el nombre del cliente. Del cliente solo sale el nombre, nunca teléfono, correo ni notas.",
    properties: {
      id: { type: :string, format: :uuid },
      branch_id: { type: :string, format: :uuid },
      professional_id: { type: :string, format: :uuid },
      resource_id: { type: :string, format: :uuid, nullable: true, description: "El recurso que asignó el motor; null si los servicios no exigen uno" },
      customer_id: { type: :string, format: :uuid },
      starts_at: { type: :string, format: "date-time", description: "UTC" },
      ends_at: { type: :string, format: "date-time", description: "UTC" },
      status: { type: :string, enum: %w[scheduled confirmed checked_in completed cancelled rescheduled no_show] },
      source: { type: :string, enum: %w[panel public_booking] },
      lock_version: { type: :integer, minimum: 0 },
      services: { type: :array, items: { "$ref" => "#/components/schemas/AppointmentService" } },
      total_price_minor: { type: :integer, format: :int64, minimum: 0 },
      currency: { type: :string, enum: %w[NIO USD] },
      rescheduled_from_id: { type: :string, format: :uuid, nullable: true, description: "La cita que esta reprogramó; null si no viene de una reprogramación" },
      cancelled_by: { type: :string, enum: Appointments::Appointment::CANCELLED_BY + [ nil ], nullable: true, description: "Quién canceló; null si no está cancelada" },
      cancellation_reason: { type: :string, enum: Appointments::Appointment::CANCELLATION_REASONS + [ nil ], nullable: true, description: "Motivo de la cancelación como código; null si no está cancelada" },
      customer_name: { type: :string, nullable: true, description: "Nombre completo del cliente; null para quien no puede verlo" }
    },
    required: %i[id branch_id professional_id resource_id customer_id starts_at ends_at status source lock_version services total_price_minor currency
                 rescheduled_from_id cancelled_by cancellation_reason customer_name],
    additionalProperties: false
  },
  CustomerAppointment: {
    type: :object,
    description: "Una cita del historial de un cliente en la sucursal: estado, horario y los nombres de profesional y servicios (aunque estén " \
                 "archivados). Sin notas, precio ni datos del cliente.",
    properties: {
      id: { type: :string, format: :uuid },
      status: { type: :string, enum: %w[scheduled confirmed checked_in completed cancelled rescheduled no_show] },
      starts_at: { type: :string, format: "date-time", description: "UTC" },
      ends_at: { type: :string, format: "date-time", description: "UTC" },
      professional: {
        type: :object, required: %i[id display_name], additionalProperties: false,
        properties: { id: { type: :string, format: :uuid }, display_name: { type: :string } }
      },
      services: {
        type: :array,
        items: {
          type: :object, required: %i[service_id name], additionalProperties: false,
          properties: { service_id: { type: :string, format: :uuid }, name: { type: :string } }
        }
      }
    },
    required: %i[id status starts_at ends_at professional services],
    additionalProperties: false
  },
  CustomerAppointmentStats: {
    type: :object,
    description: "Cifras de las citas de un cliente EN UNA SUCURSAL: cuántas hay, cuántas asistió, cuántas no, y cuándo fue la " \
                 "última visita. Solo números y una fecha, sin datos personales.",
    properties: {
      total: { type: :integer, minimum: 0, description: "Todas las citas de la sucursal menos las reprogramadas" },
      attended: { type: :integer, minimum: 0, description: "`completed` + `checked_in`" },
      no_show: { type: :integer, minimum: 0 },
      last_visit_at: { type: :string, format: "date-time", nullable: true, description: "La más reciente de las asistidas, en UTC; null si no hay" },
      upcoming: { type: :integer, minimum: 0, description: "`scheduled` o `confirmed` y posteriores a este instante; son las que lista `when=upcoming`" },
      past: { type: :integer, minimum: 0, description: "El resto de `total`: lo que lista `when=past`; `upcoming + past = total`" }
    },
    required: %i[total attended no_show last_visit_at upcoming past],
    additionalProperties: false
  },
  AppointmentInput: {
    type: :object,
    description: "Reserva desde el panel. `professional_id` es el de un hueco de la disponibilidad; el literal `any` no se acepta (422).",
    properties: {
      customer_id: { type: :string, format: :uuid },
      service_ids: { type: :array, items: { type: :string, format: :uuid }, minItems: 1, maxItems: Appointments::Availability::MAX_SERVICES, description: "Servicios de la empresa, en orden de secuencia (hasta 5; más responden 422)" },
      professional_id: { type: :string, format: :uuid },
      starts_at: { type: :string, format: "date-time", description: "ISO 8601 con segundos y zona horaria (por ejemplo `2026-11-16T10:00:00-06:00`); en el pasado o con fracción de segundo responde 422" },
      notes: { type: :string, maxLength: 500, nullable: true, description: "Texto libre, se guarda cifrado" }
    },
    required: %i[customer_id service_ids professional_id starts_at],
    additionalProperties: false
  },
  AppointmentDetail: {
    type: :object,
    description: "El detalle de una cita: lo mismo que `Appointment` más las notas (texto libre cifrado). Solo lo ve quien puede editar la cita.",
    properties: {
      id: { type: :string, format: :uuid },
      branch_id: { type: :string, format: :uuid },
      professional_id: { type: :string, format: :uuid },
      resource_id: { type: :string, format: :uuid, nullable: true, description: "El recurso que asignó el motor; null si los servicios no exigen uno" },
      customer_id: { type: :string, format: :uuid },
      starts_at: { type: :string, format: "date-time", description: "UTC" },
      ends_at: { type: :string, format: "date-time", description: "UTC" },
      status: { type: :string, enum: %w[scheduled confirmed checked_in completed cancelled rescheduled no_show] },
      source: { type: :string, enum: %w[panel public_booking] },
      lock_version: { type: :integer, minimum: 0 },
      services: { type: :array, items: { "$ref" => "#/components/schemas/AppointmentService" } },
      total_price_minor: { type: :integer, format: :int64, minimum: 0 },
      currency: { type: :string, enum: %w[NIO USD] },
      rescheduled_from_id: { type: :string, format: :uuid, nullable: true, description: "La cita que esta reprogramó; null si no viene de una reprogramación" },
      cancelled_by: { type: :string, enum: Appointments::Appointment::CANCELLED_BY + [ nil ], nullable: true, description: "Quién canceló; null si no está cancelada" },
      notes: { type: :string, nullable: true, maxLength: 500, description: "Notas operativas de la cita (nunca datos clínicos)" },
      cancellation_reason: { type: :string, enum: Appointments::Appointment::CANCELLATION_REASONS + [ nil ], nullable: true, description: "Motivo de la cancelación como código; null si no está cancelada" }
    },
    required: %i[id branch_id professional_id resource_id customer_id starts_at ends_at status source lock_version services total_price_minor currency
                 rescheduled_from_id cancelled_by cancellation_reason notes],
    additionalProperties: false
  },
  AppointmentCancelInput: {
    type: :object,
    properties: {
      reason: { type: :string, enum: Appointments::Appointment::CANCELLATION_REASONS, description: "Motivo como código de la lista cerrada; ausente o fuera de ella responde 422" }
    },
    additionalProperties: false
  },
  AppointmentRescheduleInput: {
    type: :object,
    properties: {
      starts_at: { type: :string, format: "date-time", description: "ISO 8601 con segundos y zona horaria: el nuevo inicio, que el motor debe ofrecer" },
      professional_id: { type: :string, format: :uuid, description: "Un profesional asignado a la sucursal; por defecto, el de la cita. El literal `any` no se acepta (422), como al reservar" }
    },
    required: %i[starts_at],
    additionalProperties: false
  },
  AppointmentNotesInput: {
    type: :object,
    properties: {
      notes: { type: :string, nullable: true, maxLength: 500, description: "Texto libre, se guarda cifrado; null las borra. Obligatoria: sin la clave responde 400" },
      lock_version: { type: :integer, minimum: 0, description: "La versión que el cliente leyó; si la cita cambió desde entonces responde 409 `resource.stale`" }
    },
    required: %i[notes lock_version],
    additionalProperties: false
  },
  SummaryFigures: {
    type: :object,
    description: "Las cuatro cifras de un tramo. Atendidas son solo las citas completadas; las canceladas y reprogramadas no cuentan en ninguna cifra.",
    properties: {
      attended: { type: :integer },
      no_shows: { type: :integer },
      no_show_rate: { type: :number, nullable: true, description: "Porcentaje con un decimal: ausencias sobre completadas + ausencias; nulo sin ninguna de las dos" },
      bookings: { type: :integer, description: "Citas del tramo sin canceladas ni reprogramadas, también las que siguen sin cerrar" },
      online_bookings: { type: :integer },
      online_rate: { type: :integer, nullable: true, description: "Porcentaje de `bookings` cuya reserva original fue en línea (una cita movida conserva el origen de la primera); nulo sin citas" },
      revenue: { allOf: [ { "$ref" => "#/components/schemas/AvailabilityPrice" } ], description: "Suma de los precios copiados en las citas completadas al reservar, en la moneda de la empresa" }
    },
    required: %i[attended no_shows no_show_rate bookings online_bookings online_rate revenue],
    additionalProperties: false
  },
  SummaryRankingRow: {
    type: :object,
    properties: { id: { type: :string, format: :uuid }, name: { type: :string }, attended: { type: :integer } },
    required: %i[id name attended],
    additionalProperties: false
  },
  AppointmentsSummary: {
    type: :object,
    description: "Resumen del negocio en un periodo. Solo conteos y dinero: ningún dato de cliente. Los límites se calculan en la zona de la empresa (la de su sucursal más antigua).",
    properties: {
      period: {
        type: :object,
        properties: {
          unit: { type: :string, enum: %w[month quarter year] }, from: { type: :string, format: :date }, to: { type: :string, format: :date, description: "Inclusivo" },
          through: { type: :string, format: :date, description: "Hasta dónde se midió: hoy si el periodo está en curso" }, in_progress: { type: :boolean },
          time_zone: { type: :string }
        },
        required: %i[unit from to through in_progress time_zone], additionalProperties: false
      },
      scope: {
        type: :object,
        properties: {
          branch: { type: :object, nullable: true, description: "La sucursal cuando las cifras son de una sola", properties: { id: { type: :string, format: :uuid }, name: { type: :string } }, required: %i[id name], additionalProperties: false },
          branches: {
            type: :array, description: "Las sucursales que la persona puede elegir",
            items: { type: :object, properties: { id: { type: :string, format: :uuid }, name: { type: :string }, active: { type: :boolean } }, required: %i[id name active], additionalProperties: false }
          }
        },
        required: %i[branch branches], additionalProperties: false
      },
      figures: { "$ref" => "#/components/schemas/SummaryFigures" },
      comparison: {
        type: :object,
        description: "El mismo tramo del periodo anterior si este está en curso; el periodo anterior completo si ya cerró",
        properties: {
          from: { type: :string, format: :date }, through: { type: :string, format: :date },
          first_period: { type: :boolean, description: "No hay ninguna cita anterior al periodo" },
          figures: { allOf: [ { "$ref" => "#/components/schemas/SummaryFigures" } ], nullable: true, description: "Nulo cuando el tramo comparado no tuvo citas" }
        },
        required: %i[from through first_period figures], additionalProperties: false
      },
      series: {
        type: :object,
        properties: {
          unit: { type: :string, enum: %w[day week month] },
          buckets: { type: :array, items: { type: :object, properties: { from: { type: :string, format: :date }, attended: { type: :integer } }, required: %i[from attended], additionalProperties: false } }
        },
        required: %i[unit buckets], additionalProperties: false
      },
      top_services: { type: :array, items: { "$ref" => "#/components/schemas/SummaryRankingRow" }, maxItems: 5 },
      top_professionals: { type: :array, items: { "$ref" => "#/components/schemas/SummaryRankingRow" }, maxItems: 4 },
      branch_ranking: { type: :array, items: { "$ref" => "#/components/schemas/SummaryRankingRow" }, nullable: true, description: "Nulo cuando las cifras son de una sola sucursal" },
      today: {
        type: :object, nullable: true, description: "Solo con una sucursal: el día de hoy en su zona, sea cual sea el periodo",
        properties: {
          appointments: { type: :integer }, to_confirm: { type: :integer },
          free_gaps: { type: :integer, description: "Intervalos libres continuos por profesional desde las 12:00, de al menos un paso de reserva" }
        },
        required: %i[appointments to_confirm free_gaps], additionalProperties: false
      }
    },
    required: %i[period scope figures comparison series top_services top_professionals branch_ranking today],
    additionalProperties: false
  }
)
