# ADR-0046: Recordatorios por escáner con guarda al enviar, y webhook de WhatsApp enrutado por huella del teléfono

| Campo | Valor |
| --- | --- |
| Estado | aceptada |
| Fecha | 2026-12-14 |
| Origen | M3.03 (plan revisado y decisiones del desarrollador del 2026-12-14); concreta [ADR-0045](0045-pack-de-notificaciones-y-consentimientos.md) y [06 §Escáneres](../architecture/06-events-and-jobs.md) |

## Contexto

- Los recordatorios no pueden programarse como jobs diferidos: una cita cancelada o movida dejaría un aviso huérfano
  ([06](../architecture/06-events-and-jobs.md)). El escáner tiene que recorrer **todas** las organizaciones, y
  `Tenancy::Directory` no tenía a propósito una forma de pedir «todas».
- La cita puede cambiar entre el momento en que se pide el aviso y el envío real (cola, reintentos).
- El webhook de WhatsApp llega **sin tenant**, a un número de Ceiba compartido por todas las empresas, y con el teléfono del
  cliente (PII). Los estados y el botón traen el id del mensaje enviado; un «BAJA» escrito a mano casi nunca lo trae.
- Ley 787: el contenido entrante (teléfono, texto) no debe vivir más de lo necesario ni en claro.

## Decisión

1. **Escáner por organización.** `Appointments::ReminderScanJob` (sistema, cada 5 min) toma los ids de las organizaciones
   activas con `Tenancy::Directory.active_organization_ids` (lee solo la tabla raíz `organizations`, sin `without_tenant`)
   y encola un `ReminderScanOrganizationJob` por organización con el mismo instante. Ese job, en su tenant, escanea cada
   empresa con el módulo de citas activo.
2. **Despachos y guarda al enviar.** `reminder_dispatches` (tenant) guarda un despacho por `(cita, tipo)` con `UNIQUE`; el
   despacho y la petición (`Notifications.deliver`) comparten un savepoint, y el choque único significa que otro escáner
   llegó antes. Al enviar, una **guarda** registrada por el dueño del aviso (`Notifications::SendGuards`) vuelve a mirar la
   cita: si ya no está por venir, la entrega queda `skipped_obsolete`.
3. **Política de canales por plantilla.** Cada plantilla declara su finalidad y su política: la confirmación va a todos sus
   canales; el recordatorio, al **primero con consentimiento** (WhatsApp, si no correo). Una finalidad distinta de la de la
   plantilla es un `ArgumentError`.
4. **Enrutamiento del webhook por una tabla global.** `whatsapp_message_routes` anota, al aceptar Meta cada mensaje,
   `provider_message_id`, organización, empresa, entrega y una **huella** del destinatario: HMAC-SHA256 de los dígitos del
   teléfono, con una clave derivada de `secret_key_base`. Nunca guarda el teléfono. Estados y botón se enrutan por el id
   del mensaje; un BAJA que cita un mensaje revoca en la empresa que lo envió, y uno sin cita revoca en **cada empresa que
   escribió a ese número en los últimos 60 días**, siempre al cliente cuyo teléfono actual es ese número. Las rutas se
   purgan a los 60 días.
5. **Evento entrante guardado y cifrado.** `whatsapp_inbound_events` (global) guarda cada mensaje y cada estado firmados,
   con el contenido cifrado (Active Record Encryption). La clave única es el id del mensaje, o `<id>:<estado>` para un
   estado, porque Meta repite el id del mensaje enviado en `sent`, `delivered`, `read` y `failed`. El proceso borra el
   contenido; las filas se purgan a los 30 días.
6. **Entregas.** Estado nuevo `skipped_obsolete` y columnas `delivered_at` y `read_at`; un `failed` del webhook pasa una
   entrega `sent` a `failed` con `whatsapp_<código>`. Agotar los reintentos deja `failed` / `retries_exhausted`
   (`on_exhausted:` aditivo en `Events.subscribe`).

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| `Appointments::CrossTenant` con `without_tenant` sobre `company_modules` | Solo encola organizaciones con el módulo | Camino privilegiado nuevo, `BYPASSRLS` en M4.03 |
| Revocar solo en la empresa del último mensaje | Menos amplio | Si dos negocios usan Ceiba, el BAJA cae en el equivocado: incumple el criterio 5 |
| Buscar el teléfono en `customers` de todas las organizaciones | Sin tabla nueva | Lectura de PII entre tenants; revoca en empresas que nunca escribieron |
| Encolar el cuerpo del webhook en Redis | Sin tabla | PII en Redis y en la cola muerta; sin idempotencia en base |
| Obsoleto como `failed` y estados solo al log | Sin cambio de esquema | `failed` mezcla rechazos con avisos evitados; sin evidencia de entrega |

## Consecuencias

- **Positivas:** ningún camino privilegiado nuevo; nunca se avisa de una cita que ya no está por venir; el BAJA escrito a
  mano funciona; el teléfono no queda guardado en claro en ninguna tabla nueva; base para las cuotas por organización (F6).
- **Negativas / costos aceptados:**
  - Dos tablas globales: `whatsapp_message_routes` lleva `organization_id` sin ser tabla tenant.
  - Un BAJA sin cita revoca también en empresas que el cliente quizá no quería.
  - Si Sidekiq cae más de ~5-10 min, los recordatorios de esa ventana no salen: un aviso tardío vale menos que ninguno.
  - Rotar `secret_key_base` deja sin enrutar los BAJA a mensajes enviados antes de la rotación, hasta 60 días.
- **Qué obliga a hacer:**
  - `whatsapp_message_routes` está exenta, con motivo escrito, en el guardián de tablas tenant y en la suite de
    aislamiento.
  - El webhook está fuera del catch-all y del bloqueo por 404 de Rack::Attack, con su propia regla (7).
  - Todo suscriptor nuevo no hace nada con `payload: {}`.

## Cuándo revisarla

- Si un piloto pide que el BAJA afecte solo a una empresa.
- Si Meta cambia el formato del webhook.
- Si el volumen de organizaciones hace caro un job por organización cada 5 min.
