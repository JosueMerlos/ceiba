# 14 — Notificaciones y consentimientos

> Decisiones: [ADR-0023](../adr/0023-notificaciones-como-plataforma.md), [ADR-0044](../adr/0044-reserva-publica-en-tres-pasos-y-confirmacion-siempre.md),
> [ADR-0045](../adr/0045-pack-de-notificaciones-y-consentimientos.md). Hitos: M3.01 (pack, correo, consentimiento), M3.02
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
    idempotency_key: "appointment:#{appointment.id}:confirmation"
  )
  # => [Notifications::DeliveryResult(id:, channel: "email", status: "pending" | "skipped_no_consent" | "skipped_no_address")]
end
```

- **Exige una transacción abierta** (`Notifications::NotInTransaction`): publica la petición en el outbox junto con el cambio
  del llamador. El envío ocurre después del `COMMIT`, en el suscriptor `notifications.send` (cola `notifications`).
- Crea **una entrega por canal** registrado que tenga la plantilla (la de la empresa o la de la plataforma). Sin ninguna:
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

### `Notifications::Channel` (para M3.03)

```ruby
class Notifications::WhatsappChannel < Notifications::Channel
  def key = "whatsapp"
  def provider = "meta"
  def address_for(contact) = contact.phone_e164                       # nil si no se le puede escribir
  def deliver(delivery:, contact:, message:) = ...                     # => id del mensaje del proveedor
end
Rails.application.config.to_prepare { Notifications::Channels.register("whatsapp", "Notifications::WhatsappChannel") }
```

- `message` es un `Notifications::Message` con estos campos: `subject`, `title`, `intro`, `footer_reason`, `details`,
  `action`, `note`, `unsubscribe_url` y `contact_line`.
- **Rechazo permanente:** se lanza `Notifications::DeliveryFailed.new("<código>")` y la entrega queda `failed`.
- **Cualquier otro error** se reintenta (Sidekiq).
- `deliver` corre dentro de la transacción de la entrega, como último paso: no escribe en la base.

## Finalidades

| Finalidad | ¿Exige consentimiento? | Uso |
| --- | --- | --- |
| `appointment_reminders` | Sí, por canal | Recordatorios de cita (M3.03) |
| `appointment_confirmation` | No: es transaccional, parte del servicio pedido (base legal pendiente de verificación legal, ver [13](13-privacy-ley-787.md)) | Confirmación de una reserva (M3.03) |

## Plantillas

- Hay dos plantillas de plataforma, ambas de correo: `appointment_confirmation` y `appointment_reminder`. Sus textos están
  en `packs/platform/notifications/config/locales/es-NI.yml`.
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
| `failed` | Rechazo permanente del proveedor o plantilla sin sus datos (`error_code`) |
| `skipped_no_consent` | La finalidad exige consentimiento y el canal no lo tiene |
| `skipped_no_address` | El cliente no tiene dirección en ese canal |

- **Garantía: al menos una vez.** Solo un fallo del `COMMIT` después de que el proveedor aceptó el mensaje lo repite.
- **Duplicados:** una doble entrega del evento no reenvía.
- **Concurrencia:** dos `deliver` simultáneos con la misma clave dejan una sola fila.

## Endpoints del panel

Cuelgan de `.../branches/:branch_id/customers/:customer_id/consents`:

| Método | Qué hace | Permiso en la sucursal |
| --- | --- | --- |
| `GET` | Historial, del más nuevo al más antiguo, sin la evidencia | `platform.customer.read` |
| `POST` `{ purpose, channel }` | Registra con `source = staff_entry` y el usuario en la evidencia: 201 si es nuevo, 200 si ya estaba vigente | `platform.customer.update` |
| `DELETE /:id` | Retira el consentimiento de ESTE cliente: 204; uno de otro cliente o de otra empresa da 404 | `platform.customer.update` |
