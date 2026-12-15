# 14 — Notificaciones y consentimientos

> Decisiones: [ADR-0023](../adr/0023-notificaciones-como-plataforma.md), [ADR-0044](../adr/0044-reserva-publica-en-tres-pasos-y-confirmacion-siempre.md),
> [ADR-0045](../adr/0045-pack-de-notificaciones-y-consentimientos.md), [ADR-0046](../adr/0046-recordatorios-por-escaner-y-whatsapp-enrutado-por-huella.md). Hitos: M3.01 (pack, correo, consentimiento), M3.02
> (consentimiento desde la reserva pública), M3.03 (WhatsApp, recordatorios), M4.05 (aviso versionado).

El pack `platform/notifications` es la única puerta para mandar un mensaje a un cliente. La Ley 787 se cumple aquí: ningún
otro pack consulta ni escribe consentimientos.

## API pública

Todas las llamadas corren dentro de `Tenancy.with_context`. `company:` es la empresa (cualquier objeto con `id`, p. ej.
`Current.context.company` o `Tenancy::Directory.company!(id)`); `customer:` es el **id** del cliente, que debe ser de esa
empresa (si no: `Notifications::UnknownCustomer`).

### `Notifications.deliver`

```ruby
ApplicationRecord.transaction do
  results = Notifications.deliver(
    template: "appointment_confirmation",          # clave de plantilla
    company:, customer: appointment.customer_id,
    data: { "when_short" => "jueves 10 de diciembre, 10:15 a. m.", "details" => [["Cuándo", "..."]], "action" => { "label" => "Ver o cambiar mi cita", "url" => "..." } },
    purpose: "appointment_confirmation",           # ver Finalidades
    idempotency_key: "appointment:#{appointment.id}:confirmation",
    channels: nil                                  # opcional: restringe los canales de la plantilla (p. ej. %w[whatsapp])
  )
  # => [Notifications::DeliveryResult(id:, channel: "email", status: "pending" | "skipped_no_consent" | "skipped_no_address")]
end
```

- **Exige una transacción abierta** (`Notifications::NotInTransaction`): publica la petición en el outbox junto con el cambio
  del llamador. El envío ocurre después del `COMMIT`, en el suscriptor `notifications.send` (cola `notifications`).
- **Canales según la plantilla** (`Notifications::Templates::KINDS`): cada plantilla declara su finalidad, sus canales en
  orden y su política. La finalidad pasada debe ser la de la plantilla (si no, `ArgumentError`).

  | Plantilla | Finalidad | Canales | Política |
  | --- | --- | --- | --- |
  | `appointment_confirmation` | `appointment_confirmation` | WhatsApp, correo | `:every`: una entrega por canal |
  | `appointment_reminder` | `appointment_reminders` | WhatsApp, correo | `:first_consented`: la primera con consentimiento; las anteriores quedan `skipped_no_consent` |
  | `appointment_attendance_confirmed` | `appointment_reminders` | WhatsApp | `:every` |

  Solo cuentan los canales registrados que tienen la plantilla (la de la empresa o la de la plataforma). Sin ninguno:
  `Notifications::UnknownTemplate`.
- **Idempotencia:** la clave es única por empresa y canal. Repetirla devuelve las entregas existentes y no envía nada más;
  repetirla con otro cliente, plantilla o finalidad lanza `Notifications::IdempotencyKeyReused`.
- **Datos (`data`)**, con claves string:
  - las `{{variables}}` de la plantilla;
  - los bloques opcionales `details` (filas `[etiqueta, valor]` o `[etiqueta, valor, { "label", "url" }]`, p. ej.
    «Cómo llegar»), `action` (`{ "label", "url" }`), `note`, `unsubscribe_url` y `contact_line`. Solo se aceptan URLs
    absolutas `http(s)`: un enlace con otro esquema se descarta;
  - la plataforma añade `company_name` y `customer_first_name`.

  Si falta una variable, la entrega queda `failed` (`template_data_missing`). Los datos se guardan cifrados solo mientras
  la entrega está pendiente.
- Al enviar se vuelve a comprobar el consentimiento: si se revocó entre la petición y el envío, la entrega queda
  `skipped_no_consent`.

### `Notifications::Consent`

```ruby
Notifications::Consent.grant(company:, customer:, purpose: "appointment_reminders", channel: "whatsapp",
                             source: "public_booking", evidence: { ip:, user_agent: })   # => Notifications::ConsentRecord
Notifications::Consent.revoke(company:, customer:, purpose:, channel:, source: "whatsapp_reply", evidence: { message_id: })  # => ConsentRecord | nil
Notifications::Consent.current(company:, customer:, purpose:, channel:)                  # => ConsentRecord | nil
Notifications::Consent.history(company:, customer:)                                      # => [ConsentRecord], del más nuevo al más antiguo
Notifications::Consent.latest(company:, customer:, purpose: nil)                         # => [ConsentRecord], el último de cada finalidad y canal
Notifications::Consent.find(company:, customer:, id:)                                    # => ConsentRecord | ActiveRecord::RecordNotFound
```

- `ConsentRecord` lleva `id`, `purpose`, `channel`, `source`, `notice_version`, `granted_at`, `revoked_at`, `revoke_source` y
  `current?`. La evidencia nunca sale del pack.
- **Importación CSV:** el importador de clientes registra con `Notifications::ImportConsent` (fuente `import`), solo si
  quien confirmó el lote declaró tener la evidencia ([ADR-0042](../adr/0042-importacion-csv.md), enmienda).
  - Devuelve los canales otorgados (`granted`) y los rechazados (`refused`): nunca vuelve a otorgar un canal cuyo último
    consentimiento se retiró, salvo que el retiro fuera por archivar. La fila rechazada lleva el aviso
    `previously_withdrawn` en sus `error_codes` (y `not_recorded_skipped`, o `email_missing` en `correo`, que pone el importador).
- **Archivar:** `Notifications::ArchiveHook` se registra en `Customers::Archive.after_archive`. Retira cada consentimiento
  vigente con `revoke_source = archive` y `actor_id`, en la misma transacción del archivo: si un retiro falla, el cliente
  no queda archivado.
- **Fuentes:**
  - `grant`: `public_booking`, `staff_entry`, `import`, `whatsapp_reply`;
  - `revoke`: las mismas, más `self_service` («Dejar de recibirlos» en «Mi cita») y `archive` (al archivar el cliente).
- **Evidencia admitida:** `actor_id`, `ip`, `user_agent`, `import_batch_id`, `declared_source`, `message_id`. Cualquier otra
  clave se descarta.
- **Comportamiento:**
  - `grant` con uno vigente lo devuelve sin cambios.
  - `grant` rechaza un cliente archivado (`base: archived`) y el canal `email` sin correo (`ActiveRecord::RecordInvalid`;
    la API responde 422).
  - El consentimiento por correo se mantiene si cambia el correo del cliente: es del cliente, no de la dirección.
  - `revoke` sin vigente devuelve `nil`.
  - Cada cambio real publica `platform.customer_consent_changed.v1` y se audita por id, en la transacción del llamador.
- `notice_version` vale `"draft-1"` hasta M4.05.

### `Notifications::Channel`

```ruby
class Notifications::WhatsappChannel < Notifications::Channel
  def key = "whatsapp"
  def provider = "meta"
  def address_for(contact) = contact.phone_e164.presence              # nil si no se le puede escribir
  def available?(company:, key:) = ...                                 # ¿tiene este canal la plantilla?
  def render(company:, key:, data:) = ...                              # => el mensaje del canal
  def deliver(delivery:, contact:, message:) = ...                     # => id del mensaje del proveedor
  def after_sent(delivery:, contact:, message_id:) = ...               # opcional: anotar el mensaje aceptado
end
```

- Canales registrados: `whatsapp` (antes) y `email`, en `config/initializers/notifications.rb`.
- `render` construye el mensaje del canal: el correo usa `Notifications::Templates` (un `Notifications::Message`) y
  WhatsApp, `Notifications::WhatsappTemplates` (un `Notifications::WhatsappMessage`: plantilla de Meta, idioma,
  parámetros y botones, o un texto libre).
- **Rechazo permanente:** se lanza `Notifications::DeliveryFailed.new("<código>")` y la entrega queda `failed`.
- **Cualquier otro error** se reintenta (Sidekiq). Agotados los reintentos, la entrega queda `failed` /
  `retries_exhausted`.
- `deliver` corre dentro de la transacción de la entrega, como último paso, y no escribe en la base. `after_sent` corre en
  la misma transacción que marca la entrega `sent`: WhatsApp anota ahí la ruta del mensaje en `whatsapp_message_routes`
  (ver [Webhook de WhatsApp](#webhook-de-whatsapp)).

### `Notifications::SendGuards`

```ruby
Notifications::SendGuards.register("appointment_reminder", ->(info) { ... })   # info: Notifications::DeliveryInfo
```

El dueño de un aviso puede vetarlo al enviarlo, cuando su motivo ya no existe. La guarda recibe `id`, `company_id`,
`customer_id`, `template_key` e `idempotency_key`, corre dentro de la transacción del envío justo antes del proveedor y,
si devuelve `false`, la entrega queda `skipped_obsolete`. El módulo de citas registra una para la confirmación y el
recordatorio: la cita debe seguir por venir y no haber empezado, y no ser anterior a la restauración del cliente.

## Finalidades

| Finalidad | ¿Exige consentimiento? | Uso |
| --- | --- | --- |
| `appointment_reminders` | Sí, por canal | Recordatorios de cita (M3.03) |
| `appointment_confirmation` | No: es transaccional, parte del servicio pedido (base legal verificada por el abogado, ver [13](13-privacy-ley-787.md)) | Confirmación de una reserva (M3.03) |

## Plantillas

- **Correo:** dos plantillas de plataforma, `appointment_confirmation` y `appointment_reminder`. Sus textos están en
  `packs/platform/notifications/config/locales/es-NI.yml`.
- **WhatsApp** (`Notifications::WhatsappTemplates`): las plantillas viven aprobadas en Meta; Ceiba solo guarda el nombre y
  el orden de los parámetros, como el tablero [RP-WhatsApp](https://claude.ai/artifact/WtdEAxnNRBqKiYPFLY2P4N#artboard-RP-WhatsApp):

  | Clave | Plantilla de Meta | Parámetros |
  | --- | --- | --- |
  | `appointment_confirmation` | `ceiba_cita_reservada` | nombre, empresa, cuándo, servicios, profesional, sucursal |
  | `appointment_reminder` | `ceiba_recordatorio` o, con `WHATSAPP_REMINDER_CONFIRM_BUTTON=true`, `ceiba_recordatorio_confirmar` (botón «Confirmo mi asistencia») | día, fecha y hora, empresa, sucursal, profesional |
  | `appointment_attendance_confirmed` | texto libre (dentro de la ventana de 24 h de Meta) | «¡Gracias, X! Su asistencia quedó confirmada. Le esperamos mañana.» |

  Los textos para someter a Meta están en el [runbook de WhatsApp](../playbooks/whatsapp.md). Un parámetro que falta deja
  la entrega `failed` (`template_data_missing`) en vez de enviar un hueco.
- **Modo sandbox** (por defecto fuera de producción, `WHATSAPP_MODE=sandbox`): nada sale del proceso; el envío se registra
  en el log (`notifications.whatsapp.sandbox`) y devuelve un id `sandbox-…`.
- La provisión de una organización copia esas plantillas en su empresa (`notification_templates`, editable más adelante).
- Una empresa sin copia usa el texto de la plataforma.
- El correo usa tablas y estilos en línea, como el tablero
  [RP-Correo](https://claude.ai/artifact/WtdEAxnNRBqKiYPFLY2P4N#artboard-RP-Correo):
  - cabecera con el logo de la empresa (o sus iniciales sobre el color de marca) y su nombre;
  - título, introducción, filas de detalle, botón con el color de marca y nota;
  - pie con el motivo del envío, el enlace de baja opcional, la línea de contacto y «Enviado con Ceiba en nombre de X».
- El remitente visible es el nombre de la empresa. La dirección de envío es `NOTIFICATIONS_FROM_ADDRESS` (en desarrollo,
  `citas@ceiba.localhost`).

## Entregas (`deliveries`)

| Estado | Significado |
| --- | --- |
| `pending` | Pedida; espera al suscriptor. Única con `payload` (cifrado) |
| `sent` | Entregada al proveedor (`provider`, `provider_message_id`, `sent_at`) |
| `failed` | Rechazo permanente del proveedor, plantilla sin sus datos, reintentos agotados (`retries_exhausted`) o un `failed` posterior de Meta (`whatsapp_<código>`) |
| `skipped_no_consent` | La finalidad exige consentimiento y el canal no lo tiene |
| `skipped_no_address` | El cliente no tiene dirección en ese canal |
| `skipped_obsolete` | La guarda del dueño del aviso lo vetó al enviar (p. ej. la cita se canceló) |

- `delivered_at` y `read_at` llegan por el webhook de WhatsApp, con la hora de Meta, sin depender del orden de llegada.

- **Garantía: al menos una vez.** Solo un fallo del `COMMIT` después de que el proveedor aceptó el mensaje lo repite.
- **Duplicados:** una doble entrega del evento no reenvía.
- **Concurrencia:** dos `deliver` simultáneos con la misma clave dejan una sola fila.

## Webhook de WhatsApp

`GET` y `POST /api/webhooks/whatsapp` (fuera de `/api/v1`: su contrato es el de Meta). Detalles de seguridad en
[11 §Webhooks](11-security.md#webhooks-de-whatsapp).

- **`GET`:** la verificación de la suscripción de Meta devuelve `hub.challenge` solo con `WHATSAPP_VERIFY_TOKEN`; si no, 403.
- **`POST`:** exige la firma del cuerpo con `WHATSAPP_APP_SECRET` (401 si falta o no coincide). Guarda cada mensaje y cada
  estado en `whatsapp_inbound_events`, con el contenido cifrado y clave única (`<id>` o `<id>:<estado>`), y responde 200.
  Un `Notifications::WhatsappInboundJob` procesa cada evento una vez y borra su contenido:
  - **estado** `delivered` / `read` / `failed` → la entrega del mensaje enviado;
  - **texto** «BAJA» o «STOP» (sin importar mayúsculas, tildes, espacios ni puntuación; «Bajar la cita» no cuenta) → retira
    los consentimientos de WhatsApp del cliente con `source: "whatsapp_reply"` y el id del mensaje como evidencia: en la
    empresa del mensaje citado o, si no cita ninguno, en cada empresa que le escribió a ese número en los últimos 60 días.
    Solo al cliente cuyo teléfono **actual** es ese número: un número reasignado no da de baja a su antiguo dueño;
  - **botón** `confirm_attendance` → publica `platform.notification_reply_received.v1` (ids, plantilla y clave de la
    entrega) en el tenant de la entrega citada; el módulo de citas confirma la cita y agradece.
- **Sin ruta todavía:** Meta puede informar de un mensaje antes de que confirme la transacción que lo envió. Un estado
  (`delivered` / `read` / `failed`) o un botón sin ruta se reintenta mientras el evento tiene menos de 10 minutos; pasado
  ese margen se procesa sin efecto. `sent` no tiene efecto y no espera. Un evento repetido que sigue sin procesar (su
  encolado falló) se vuelve a encolar.
- **Enrutamiento:** `whatsapp_message_routes` (global) asocia cada mensaje enviado con su organización, empresa y entrega, y
  guarda el destinatario solo como `Notifications::RecipientDigest` (HMAC-SHA256 de los dígitos, clave derivada de
  `secret_key_base`). Cada efecto corre en el tenant de la ruta.
- **Purga** (`Notifications::WhatsappPurgeJob`, diaria): rutas de más de 60 días y eventos de más de 30.

## Endpoints del panel

Cuelgan de `.../branches/:branch_id/customers/:customer_id/consents`:

| Método | Qué hace | Permiso en la sucursal |
| --- | --- | --- |
| `GET` | Historial, del más nuevo al más antiguo, sin la evidencia | `platform.customer.read` |
| `POST` `{ purpose, channel }` | Registra con `source = staff_entry` y el usuario en la evidencia: 201 si es nuevo, 200 si ya estaba vigente | `platform.customer.update` |
| `DELETE /:id` | Retira el consentimiento de ESTE cliente: 204; uno de otro cliente o de otra empresa da 404 | `platform.customer.update` |
