# ADR-0045: Pack de notificaciones: consentimiento por canal, entregas idempotentes y envío por el outbox

| Campo | Valor |
| --- | --- |
| Estado | aceptada |
| Fecha | 2026-12-09 |
| Origen | M3.01 (plan revisado y decisiones del desarrollador del 2026-12-09); concreta [ADR-0023](0023-notificaciones-como-plataforma.md) y la decisión 6 de [ADR-0044](0044-reserva-publica-en-tres-pasos-y-confirmacion-siempre.md) |

## Contexto

- ADR-0023 fija el pack `platform/notifications` y la llamada `Notifications.deliver`. ADR-0044 añade la finalidad
  transaccional `appointment_confirmation`, que se envía siempre, y pide un consentimiento **por canal** para los
  recordatorios.
- [13-privacy-ley-787](../architecture/13-privacy-ley-787.md) esbozaba `consents` con `channel` nulo («todos») y solo la
  fecha de revocación.
- Cada job tenant corre dentro de `Tenancy.with_context`, que siempre abre una transacción, y su contexto trae solo la
  organización.
- Los datos de contacto del cliente son privados del pack `customers`, y `Customers::Lookup` no los entrega.
- M3.02 (reserva pública) y M3.03 (WhatsApp, recordatorios) programan contra esta API en paralelo.

## Decisión

1. **Consentimiento por canal, append-only lógico.**
   - `consents.channel` es obligatorio (`email` o `whatsapp`); «todos los canales» se expresa con una fila por canal.
   - Hay como mucho una fila vigente por (cliente, finalidad, canal), por índice único parcial.
   - Revocar llena `revoked_at` una sola vez, junto con `revoke_source` y `revoke_evidence`: el Reglamento, en su art. 12,
     pide poder demostrar también la revocación. Volver a otorgar crea otra fila.
   - La evidencia solo admite `actor_id`, `ip`, `user_agent`, `import_batch_id`, `declared_source` y `message_id`, y nunca
     sale por la API.
2. **API pública con `company:` explícito.**
   - Las firmas son `Notifications.deliver(template:, company:, customer:, data:, purpose:, idempotency_key:)` y
     `Notifications::Consent.grant/revoke/current/history(company:, customer:, ...)`.
   - El cliente debe ser de esa empresa: la FK compuesta `(organization_id, company_id, customer_id)` lo garantiza también
     en la base.
   - Se añade `company:` a la firma del hito porque el contexto de un job no trae empresa.
3. **Una entrega por canal, idempotente.**
   - `deliveries` es única por `(organización, empresa, idempotency_key, canal)`. Repetir la clave devuelve la entrega
     existente.
   - Usar la misma clave con otro cliente, otra plantilla u otra finalidad lanza `IdempotencyKeyReused`.
   - Sin consentimiento, la entrega queda `skipped_no_consent`; sin dirección, `skipped_no_address`.
   - El registro no guarda la dirección. Los datos del llamador (`payload`) van **cifrados** y solo mientras la entrega está
     `pending`: un CHECK lo exige y se borran al pasar a `sent` o `failed`.
4. **Envío por el outbox, al menos una vez.**
   - `deliver` exige una transacción abierta y publica `platform.notification_requested.v1`.
   - El suscriptor `notifications.send` hace, en orden: bloquea la entrega, vuelve a comprobar el consentimiento, renderiza
     y envía como **último paso** dentro de su transacción.
   - Solo un fallo del `COMMIT` después del envío puede repetir un mensaje. El SMTP tiene timeouts cortos.
   - Un rechazo permanente del proveedor deja la entrega `failed` con su código; un error transitorio se reintenta.
5. **Plantillas por empresa con respaldo de plataforma.**
   - La provisión copia en la empresa las plantillas por defecto (los textos del locale del pack).
   - Una empresa sin copia, por ejemplo una añadida con `AddCompany`, que no tiene hooks, usa el texto de la plataforma.
   - Las variables `{{x}}` se escapan, y una variable que falta deja la entrega `failed` en lugar de enviar un hueco.
6. **`Customers::Contact`, excepción documentada.**
   - Es la única API pública que entrega correo y teléfono del cliente a otro pack, y solo para el envío de notificaciones.
   - No se puede limitar estáticamente quién la llama: queda como regla en el doc 02 y en la revisión.
7. **Correo con la marca de la empresa.**
   - Remitente visible: nombre de marca o de la empresa, saneado; dirección de envío `NOTIFICATIONS_FROM_ADDRESS`.
   - Lleva el logo con URL absoluta, o las iniciales sobre el color de marca, y si no hay marca, el verde de Ceiba.
   - Producción falla nombrando `NOTIFICATIONS_FROM_ADDRESS` o `PUBLIC_HOST` si faltan.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| `channel` nulo = todos (boceto de 13) | Una fila para «acepta todo» | ADR-0044 pide casilla por canal; la vigencia y la revocación por canal se vuelven ambiguas |
| Tomar la empresa del contexto | Firma del hito sin cambios | En un job no hay empresa en el contexto; el escáner de M3.03 no podría comprobarla |
| Encolar un job de Sidekiq tras el `COMMIT` para enviar fuera de transacción | El envío no retiene la conexión | Si Redis falla en ese momento, la entrega queda pendiente sin nadie que la reintente; habría que construir un barrido entre organizaciones (camino privilegiado) |
| Guardar el mensaje ya renderizado | El suscriptor no necesita los datos | Igual hay que cifrarlo y borrarlo; y una plantilla editada entre la petición y el envío no se respetaría |
| **Lo elegido** | Atómico con el caso de uso, idempotente, sin PII persistente | Un duplicado posible si falla el `COMMIT` después de enviar |

## Consecuencias

- **Positivas:**
  - Cualquier módulo envía con una llamada.
  - El consentimiento se verifica dos veces (al pedir y al enviar), y el historial es la evidencia.
  - M3.03 solo añade un canal (`Notifications::Channels.register("whatsapp", ...)`).
- **Negativas / costos aceptados:**
  - Hay una ventana de duplicado al enviar (al menos una vez).
  - El envío retiene la transacción del suscriptor mientras habla con el proveedor.
  - Se crea una puerta de datos de contacto entre packs.
- **Qué obliga a hacer:**
  - M3.02 llama `Consent.grant(source: "public_booking", evidence: { ip:, user_agent: })`.
  - M3.03 registra el canal de WhatsApp y usa claves de idempotencia por cita y tipo.
  - M4.04 configura el SMTP de producción con timeouts, `NOTIFICATIONS_FROM_ADDRESS` y `PUBLIC_HOST`.
  - M4.05 versiona el aviso (hoy `draft-1`).

## Cuándo revisarla

- Si aparecen duplicados reales en producción.
- Si un proveedor ofrece idempotencia propia.
- Si el envío lento retiene conexiones del pool.
- Si el abogado concluye que la confirmación necesita consentimiento.

## Decisiones del desarrollador sobre el ciclo del consentimiento (2026-12-10)

- Archivar un cliente retira sus consentimientos vigentes (`revoke_source = archive`), en la transacción del archivo.
- Un archivo CSV no vuelve a otorgar un canal retirado por el cliente o el staff; un retiro por archivar no lo impide.
- El consentimiento por correo se mantiene si cambia el correo: es del cliente, no de la dirección.
- Declarar la evidencia al importar exige `platform.customer.update`.
- `declared_source` es texto libre y se trata como PII.

Detalle en [13](../architecture/13-privacy-ley-787.md) y [14](../architecture/14-notifications.md).

