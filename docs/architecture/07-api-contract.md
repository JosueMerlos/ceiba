# 07 — Contrato API

> Decisiones: [ADR-0012](../adr/0012-contrato-openapi-y-cliente-generado.md), [ADR-0016](../adr/0016-credenciales-por-superficie.md). Hito: M0.06 (y cada hito que agrega endpoints). Estado: **implementado en M0.06; la autenticación, CSRF y los endpoints `auth` en M0.07** (errores, paginación, serializers, contrato, cliente y check de drift); lo que sigue pendiente se marca en cada sección.

## Principios

1. **El contrato es un artefacto versionado**: `backend/openapi/v1.yaml`, generado a partir de los specs de rswag y commiteado.
2. **El frontend nunca escribe tipos a mano** para respuestas de la API: los genera desde el contrato.
3. **CI falla si el contrato y el cliente generado divergen**, o si un endpoint no está documentado.

## Superficies

| Prefijo | Consumidor | Credencial |
| --- | --- | --- |
| `/api/v1/...` | Panel (SPA) e integradores | Cookie de sesión (M0.07) **o** API key (`Authorization: Bearer`, M4.02b) solo en las operaciones que declaran `bearerAuth` |
| `/api/public/v1/c/:slug/...` | `apps/booking` (anónimo) | Ninguna; rate limit por IP + slug. Implementado en M1.04: disponibilidad, con la empresa resuelta por `Tenancy::PublicDirectory` y un `404` uniforme para todo lo que no aplica ([ADR-0036](../adr/0036-motor-de-disponibilidad-completo-y-superficie-publica.md)). M3.02 suma la página de reserva (`GET /c/:slug`, todo lo que los tres pasos necesitan en una petición) y la reserva (`POST /c/:slug/appointments`, con `Idempotency-Key`; la respuesta nunca lleva datos del cliente) ([ADR-0044](../adr/0044-reserva-publica-en-tres-pasos-y-confirmacion-siempre.md)) |
| `/api/public/v1/manage/:token/...` | Cliente con enlace firmado | Token de un uso |
| `/api/v1/platform/...` | `apps/backoffice` (M4.01a1), solo en `admin.<dominio>` | Cookie de sesión de `PlatformStaff` (`ceiba_platform_session`) + 2FA. Rutas en M4.01a1: `auth/login`, `auth/mfa`, `auth/mfa/enrollment` y su `confirmation`, `auth/session` y `auth/logout`; errores `422 platform.mfa_code_invalid` y `409 platform.mfa_already_enabled`. `404` uniforme a quien no es staff, con o sin sesión del panel; solo `/api/v1/platform/auth/*` responde a un anónimo ([ADR-0049](../adr/0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md), [ADR-0050](../adr/0050-back-office-como-app-aparte-en-su-propio-subdominio.md)) |
| `/api/v1/support/...` | Panel en modo soporte (M4.01a2) | Código de un solo uso para abrir la sesión; después, cookie `ceiba_support_session` + `X-Ceiba-Support-Grant` ([ADR-0050](../adr/0050-back-office-como-app-aparte-en-su-propio-subdominio.md)) |
| `/api/webhooks/whatsapp` | Meta | HMAC `X-Hub-Signature-256` |

## Recursos y contexto en la ruta

```
/api/v1/me
/api/v1/organizations/:organization_id/companies
/api/v1/organizations/:organization_id/companies/:company_id/branches
/api/v1/organizations/:organization_id/companies/:company_id/appointments?branch_id=…
```

- `organization_id`, `company_id` y `branch_id` **nunca** vienen del body: salen de la ruta (o de un filtro validado) y se cruzan con los memberships del principal.
- Profundidad máxima: organización → empresa → recurso. La sucursal va como filtro o atributo, no como cuarto nivel de anidación.

## Convenciones

| Tema | Convención |
| --- | --- |
| Formato | JSON; claves en `snake_case`; fechas ISO 8601 en **UTC** con `Z`; la zona de la sucursal se entrega aparte (`branch.time_zone`) |
| IDs | UUIDv7 como string |
| Dinero | `{ "amount_minor": 150000, "currency": "NIO" }`; nunca floats |
| Serialización | **Alba** (rápido, explícito); un serializer por representación |
| Paginación | **Por cursor**: `?limit=50&after=<cursor opaco>` → `{ data: [...], page: { next_cursor, has_more } }`. Nada de `OFFSET` |
| Filtros | Parámetros explícitos y documentados (`?status=scheduled&from=…&to=…`); nada de filtros genéricos tipo `q[...]` |
| Escrituras idempotentes | Header `Idempotency-Key` obligatorio en la creación de citas (panel y pública) y recomendado en cualquier `POST` |
| Concurrencia optimista | `lock_version` en los recursos editables; un `PATCH` con versión vieja → `409` |
| Versionado | `/v1` en la ruta. Agregar campos no rompe; quitar o renombrar exige `v2`. Política de deprecación: header `Sunset` + 6 meses |

## Errores: `application/problem+json` (RFC 9457)

```json
{
  "type": "urn:ceiba:error:appointments.slot_unavailable",
  "title": "El horario ya no está disponible",
  "status": 409,
  "code": "appointments.slot_unavailable",
  "detail": "Otro cliente reservó ese horario hace un momento.",
  "instance": "/api/v1/organizations/…/appointments",
  "request_id": "…",
  "errors": [{ "field": "starts_at", "code": "taken", "message": "…" }]
}
```

| Status | Cuándo |
| --- | --- |
| 400 | Request mal formada (JSON inválido, parámetro de tipo incorrecto) |
| 401 | Sin credencial válida |
| 403 | Autenticado pero sin permiso |
| 404 | No existe **o** no es visible para el principal **o** el módulo está inactivo (no se revela la existencia) |
| 409 | Conflicto: horario tomado, transición de estado inválida, `lock_version` vieja, `Idempotency-Key` reutilizada con otro cuerpo |
| 422 | Validación de dominio (con `errors[]` por campo) |
| 429 | Rate limit, con `Retry-After` y cabeceras `RateLimit-*` |
| 500 | Solo bugs. **Nunca** una regla de negocio |

`code` es estable y traducible: el frontend lo mapea a mensajes con i18n.

### Implementación (M0.06)

- **Un solo constructor:** `Api::Problem` arma el cuerpo (`type`, `title`, `status`, `code`, `instance`, `request_id` y, solo si el error los define, `detail`, `errors[]` y `details`). `Content-Type: application/problem+json`. `request_id` es el de `X-Request-Id` (se respeta el que manda el cliente y siempre se devuelve la cabecera).
- **Rescates centralizados** en `Api::BaseController` (concern `Api::ErrorHandling`): todo controlador de la API hereda de él (`Api::V1::<Pack>::XController < Api::BaseController`). Los errores que ocurren **antes** de llegar a un controlador (JSON mal formado en el cuerpo, ruta inexistente) los cubren `config.exceptions_app` (`Api::ExceptionsApp`); fuera de `/api` Rails responde como siempre. Las sondas `/api/health` y `/api/ready` **no** heredan de `Api::BaseController`: son infraestructura y siguen devolviendo su JSON simple.
- **Registro de errores de dominio → `code`:** `Api::ErrorRegistry.register(Clase, status:, code:, title:, detail:, errors:, details:)`. Cada pack registra lo suyo en `config/initializers/api_errors.rb` (dentro de `to_prepare`); el registro de plataforma (`backend/config/initializers/api_errors.rb`) cubre Active Record, parámetros y paginación. Se resuelve por la clase más específica de la jerarquía; `code` es **único** (registrar el mismo para dos clases lanza `ArgumentError`). `status`, `code`, `title`, `detail`, `errors` y `details` aceptan un valor o un callable que recibe la excepción. **El mensaje de la excepción nunca sale por defecto**: lo que se expone lo decide el registro.
- **`details`, miembro de extensión (RFC 9457 §3.2):** un objeto con los datos de máquina propios de UN error (un conteo, una fecha, un id), para que el cliente actúe sin leer texto. Solo lo emiten los errores que lo registran; los demás no traen la clave. El esquema `Problem` compartido no cambia (`additionalProperties: false`): cada error con `details` declara su propio esquema en el contrato (p. ej. `UpcomingAppointmentsProblem`) y su respuesta lo referencia. Nunca lleva datos personales.
- **`title` por i18n:** clave `api.errors.<code>` en el locale `es-NI` (de la plataforma o del pack); sin traducción, la frase estándar del status.
- **`type` es un URN estable** (`urn:ceiba:error:<code>`), no una URL (**desvío** de lo que decía este documento): todavía no hay dominio de documentación y un URL inexistente sería una referencia colgante. RFC 9457 admite cualquier URI; cuando exista el dominio se cambia en un solo sitio (`Api::Problem#to_h`) sin tocar los `code`.

| `code` | Status | Origen |
| --- | --- | --- |
| `route.not_found` | 404 | Ruta inexistente bajo `/api`; también el endpoint de ejemplo cuando está desactivado |
| `resource.not_found` | 404 | `ActiveRecord::RecordNotFound` (incluye un id que no es UUID) |
| `validation.failed` | 422 | `ActiveRecord::RecordInvalid`; `errors[]` = `{ field, code, message }` por cada error de Active Model |
| `resource.stale` | 409 | `ActiveRecord::StaleObjectError` (`lock_version` vieja) |
| `resource.conflict` | 409 | `ActiveRecord::RecordNotUnique` (sin exponer SQL ni nombre de índice) |
| `request.invalid` | 400 | Parámetro obligatorio ausente (`errors[]` con el campo) |
| `request.malformed` | 400 | JSON mal formado |
| `request.unsupported_media_type` | 415 | Mutación con cuerpo que no es `application/json` (`ApiRequestGuard`) |
| `request.query_not_allowed` | 400 | Mutación con parámetros en la query string |
| `request.bad_request` | 400 | `ActionController::BadRequest` |
| `pagination.invalid_cursor` / `pagination.invalid_limit` | 400 | Cursor manipulado o `limit` fuera de 1–100 |
| `tenancy.slug_taken` | 409 | `Tenancy::ProvisioningFailed(:slug_taken)` |
| `tenancy.slug_reserved` / `tenancy.invalid` | 422 | `Tenancy::ProvisioningFailed`; `errors[]` con `company.slug`, etc. |
| `tenancy.inconsistent_context` | 404 | `Tenancy::InconsistentContext` (no se revela qué entidad existe) |
| `auth.unauthenticated` | 401 | Sin sesión válida (cookie ausente, desconocida, revocada o vencida). **Toda** ruta de la API lo devuelve salvo la allowlist ([11](11-security.md#deny-by-default-m007)) |
| `auth.invalid_credentials` | 401 | Login con correo inexistente **o** contraseña errónea (misma respuesta) |
| `auth.csrf_invalid` | 403 | Mutación con sesión sin `X-CSRF-Token` correcto |
| `auth.origin_forbidden` | 403 | Mutación con `Origin`/`Referer` que no es el origen propio |
| `idempotency.request_in_progress` | 409 | Otra petición con la misma clave sigue en curso y no terminó en 5 s; reintentar con la misma clave (M0.11) |
| `idempotency.key_reused` | 409 | `Idempotency-Key` ya usada con otro método, ruta o cuerpo (M0.11) |
| `idempotency.key_required` / `idempotency.key_invalid` | 400 | Endpoint con `required: true` sin el header; clave vacía, de más de 255 caracteres o no ASCII imprimible (M0.11) |
| `rate_limit.exceeded` | 429 | Ventana de Rack::Attack agotada (login por IP o correo, catch-all). `Retry-After` y `RateLimit-*`; lo responde un middleware, no un controlador ([11](11-security.md)) |
| `request.too_large` | 413 | Cuerpo de `POST /api/v1/auth/login` de más de 4 KB (o sin longitud conocida): lo rechaza Rack::Attack. También el `PATCH` multipart de la marca de más de 8 MiB o sin `Content-Length` (`ApiRequestGuard`) |
| `request.blocked` | 403 | Agente de usuario vacío o de un escáner conocido; lo responde un middleware |
| `auth.locked` | 429 | Demasiadas contraseñas erróneas para ese correo (tenga o no cuenta). `Retry-After` = lo que queda |
| `auth.password_breached` | 422 | La contraseña aparece en filtraciones conocidas; `errors[]` señala `password` |
| `auth.reset_link_invalid` | 422 | El enlace para restablecer no existe, ya se usó o venció |
| `rate_limit.blocked` | 429 | IP bloqueada 1 h por 404/405 repetidos (regla 8). `Retry-After` = lo que queda de bloqueo |
| `appointments.has_upcoming_appointments` | 422 | Archivar un profesional o recurso con citas por delante (agendadas o confirmadas que aún no terminan). `details` = `{ upcoming_count, next_starts_at (UTC), next_branch_id }`, esquema `UpcomingAppointmentsProblem`; sin datos de clientes |
| `appointments.archive_conflict` | 409 | Archivar un profesional o recurso se cruzó con una reserva en curso y la base lo resolvió con un deadlock: no se archivó nada; reintentar |
| `api_key.not_allowed` | 403 | Una clave de API válida en una ruta que no admite claves (M4.02b) |
| `api_key.limit_reached` | 409 | La organización ya tiene 2 claves activas |
| `api_key.not_rotatable` | 409 | Solo se rota cuando hay una sola clave activa y sin fecha de apagado |
| `internal.error` | 500 | Cualquier excepción sin registrar |

- **`Tenancy::TenantMismatch` y `Tenancy::TenantIsImmutable` no se registran a propósito:** solo se lanzan si el servidor intentó escribir en otro tenant, es decir, ante un **bug**. Responden `500 internal.error` genérico y el detalle va al log. Si algún día una regla de negocio los lanzara de forma legítima, se registran con su status.
- **Errores de cliente no registrados:** si Rails ya clasifica la excepción con un status < 500 (método HTTP desconocido, token inválido...), se responde ese status con `code: "http.<status>"` y **no** se reporta como bug; están registrados con code propio `request.method_not_allowed` (405), `request.not_acceptable` (406), `request.unknown_format` (406) y `request.not_implemented` (501). Solo `internal.error` se reporta. Fuera de `/api`, `exceptions_app` delega en Rails con el `env` intacto.
- **Un 500 nunca lleva stacktrace ni detalles internos, tampoco en desarrollo:** el cuerpo es `{ type, title, status, code, instance, request_id }` y nada más. El detalle real (clase, mensaje, backtrace limpio) va a `Rails.logger.error` y a `Rails.error.report` (donde se enganchará el servicio de errores), etiquetado con el `request_id`; quien depura busca ese id en el log. Para que valga también en desarrollo y test, `consider_all_requests_local = false` en esos entornos (sin la página de depuración de Rails, que mostraría el trace como JSON).

## Paginación por cursor (M0.06)

`Api::Pagination::Cursor.paginate(scope, limit:, after:)` → `{ records, next_cursor, has_more }`; en un controlador, `render_page(scope, serializer: XSerializer)` responde `{ "data": [...], "page": { "next_cursor": "…", "has_more": true } }`.

- **Orden = clave primaria ascendente.** El UUIDv7 lleva el instante de creación en sus primeros bits ([09](09-data-conventions.md)), así que ordenar por id es ordenar por creación. Las filas **confirmadas antes de empezar el recorrido** no se duplican ni se omiten aunque se inserten otras entre páginas (con `OFFSET`, una inserción las desplazaría). Criterio 6: 120 registros con `limit=50` → 3 páginas (50, 50, 20), también con inserciones entre páginas.
- **Límite conocido (concurrencia):** el id se genera en el `INSERT`, no en el `COMMIT`, y `uuidv7()` solo es monótono **dentro de una sesión**; además se pueden fijar ids explícitos. Una fila insertada concurrentemente puede quedar con un id menor que el cursor y no aparecer en ese recorrido (sí en el siguiente). Es la garantía de un listado, no la de un log de eventos (para eso está el outbox).
- **Índice:** para listados de tablas tenant, `(organization_id, id)` (la paginación filtra por tenant y ordena por `id`); la PK sola obligaría a filtrar tras recorrerla. Cada hito que añada un listado lo crea con la tabla (`create_tenant_table` + índice).
- **`has_more` sin contar:** se piden `limit + 1` filas. Con exactamente `limit` filas no hay página vacía de más.
- **Cursor opaco y FIRMADO:** `{ id }` firmado con `ActiveSupport::MessageVerifier` (clave derivada de `secret_key_base`, propósito `cursor`, URL-safe). Un cursor manipulado, inventado o de otro propósito → `400 pagination.invalid_cursor`. Está firmado, **no cifrado**: el cliente no debe interpretarlo, pero no es un secreto.
- **`limit`:** entero entre 1 y 100 (50 por defecto). Fuera de rango o no entero → `400 pagination.invalid_limit` (se rechaza, no se recorta en silencio).
- El orden del scope recibido se **descarta** (`reorder` por id); sus filtros se conservan. Un recurso que necesite otro orden (p. ej. citas por `starts_at`) extiende el cursor con ese hito, no con `OFFSET`.
- Pendiente de uso real: el endpoint de ejemplo es de un solo registro; el primer listado (M1) usa `render_page`. La API está cubierta por `spec/services/api/pagination/cursor_spec.rb` y `spec/requests/api/pagination_spec.rb` (con una sonda de test, que no existe en la aplicación).
- **Excepción documentada:** la agenda de citas (`GET …/branches/:branch_id/appointments?from&to`) no usa cursor: necesita el rango entero, así que limita el rango a 31 días y responde `422 appointments.agenda_invalid` por encima de 1000 citas en vez de truncar ([ADR-0038](../adr/0038-ciclo-de-vida-de-la-cita.md)).

## Serialización con Alba (M0.06)

- `Api::Serializer` (base, incluye `Alba::Resource`) y **un serializer por representación** en `app/serializers/<pack>/` (`Tenancy::OrganizationSerializer`). Lo que no se lista no sale.
- Fechas: tipo registrado `:iso8601` (`attributes created_at: :iso8601`) → UTC con `Z` y milisegundos.
- El contrato lo vigila doble: el spec de rswag valida cada respuesta real contra el esquema (`required` + `additionalProperties: false`, escritos a mano porque el modo estricto de rswag vuelve obligatorios los campos opcionales como `detail`), así que un campo de más o de menos en el serializer rompe ese spec; y el check de drift exige que `openapi/v1.yaml` coincida con lo que generan los specs.

## Idempotencia (M0.11)

> Código: pack `platform/idempotency` (`backend/packs/platform/idempotency`). Concern `Idempotency::Idempotent`.

```
idempotency_keys
  organization_id, principal_key, key, request_fingerprint (SHA-256 de método + ruta + cuerpo), response_status,
  response_body (CIFRADO), response_headers (jsonb: Location), content_type, expires_at (24 h), created_at, updated_at
  UNIQUE (organization_id, principal_key, key)
```

```ruby
class AppointmentsController < Api::BaseController
  around_action :in_organization            # abre Tenancy.with_context (M0.08)
  include Idempotency::Idempotent
  idempotent :create, required: true        # declarar DESPUÉS del filtro que abre el contexto
end
```

- Misma clave y mismo fingerprint → NO se ejecuta la acción: se devuelve la respuesta guardada (estado, cuerpo, `Content-Type`, `Location`) con `Idempotency-Replayed: true`.
- **Fingerprint:** SHA-256 de método + ruta **con query** + cuerpo **tal cual llegó**. El JSON se compara por **bytes**: el mismo contenido con otro orden de claves es otra petición (un cliente que reintenta reenvía los mismos bytes; canonizar el JSON no compensa el riesgo de equiparar peticiones distintas). Los `multipart` solo existen en un punto, el `PATCH` de la marca de una empresa (excepción estrecha de `ApiRequestGuard`, [ADR-0039](../adr/0039-archivos-de-branding-y-rutas-de-activestorage.md)): ahí no hay `Idempotency-Key` (reintentar el mismo `PATCH` es idempotente por naturaleza: fija valores). El resto sigue con `application/json` y sin query string, así que no hace falta un fingerprint sobre parámetros parseados.
- Misma clave y distinto fingerprint (otro cuerpo, **otra ruta u otro método**) → `409 idempotency.key_reused` (el cuerpo guardado no se revela).
- Sin header: la acción corre normal, salvo `required: true` → `400 idempotency.key_required`. Clave inválida (vacía, > 255 caracteres, fuera de ASCII imprimible) → `400 idempotency.key_invalid`.
- **Solo las respuestas 2xx se guardan.** Un error (422, excepción) libera la clave: el cliente puede corregir y reintentar con la misma. Las filas vencidas (24 h) se ignoran y se reemplazan al reutilizar la clave.
- **Desvío de la forma original (`UNIQUE (organization_id, key)`):** la unicidad incluye al principal (`principal_key` = `user:<uuid>`, `api_key:<uuid>`... o `anonymous` para la reserva pública). Con la clave global por organización, el segundo usuario que eligiera la misma clave recibiría la **respuesta guardada del primero** (fuga). Una sola columna de texto y no `(type, id)`, porque un `UNIQUE` no trata los `NULL` como iguales y el anónimo no tiene id. La reserva pública anónima comparte alcance dentro de la organización: la protege la entropía de la clave (UUID); añadir IP o slug al alcance si hiciera falta (M2).
- **Concurrencia (dos peticiones simultáneas con la misma clave):** la reserva (INSERT de la fila) y la acción corren en la **misma transacción** (se une a la del contexto). La segunda petición choca en el índice único y **espera** a que la primera confirme o revierta: si confirma, lee la fila y repite la respuesta; si revierte, la reserva desaparece y la segunda se ejecuta. Nunca corren dos acciones con la misma clave, y la clave y el recurso nacen o desaparecen juntos. **La espera está acotada:** `lock_timeout` de 5 s (`Idempotency::Processor::LOCK_TIMEOUT`) solo durante la reserva; vencida, `409 idempotency.request_in_progress` y el cliente reintenta con la misma clave (la primera ya habrá terminado y se repite su respuesta). La acción en sí no lleva ese límite: sigue sujeta a `statement_timeout`.
- **Anónimos (reserva pública):** el alcance es `anonymous` y lo comparten todos los anónimos de la organización, así que la **entropía de la clave** es la protección: para un principal sin sesión la clave debe tener **formato UUID** (`400 idempotency.key_invalid` si no). No se añade la IP al alcance a propósito: un cliente móvil que reintenta tras cambiar de red perdería la idempotencia y duplicaría la cita, que es justo lo que la clave evita.
- **Datos en reposo:** `response_body` se guarda **cifrado** (Active Record Encryption, no determinista: no se busca por él) porque es una respuesta de negocio que puede llevar datos personales. Las claves se derivan de `secret_key_base` en desarrollo y test y vienen del entorno en producción ([09](09-data-conventions.md#datos-personales-pii)). **Retención:** `Idempotency::PurgeExpiredJob` (sidekiq-cron, 03:37 UTC, cola `low`, por lotes de 1 000, recorriendo cada organización en su contexto) borra las claves vencidas.
- Requiere un contexto de tenancy abierto y, si la acción es autenticada, `Current.principal`. Sin contexto lanza `Idempotency::MissingContext` (bug, `500`).
- **Contrato:** `components.parameters.IdempotencyKey` / `IdempotencyKeyRequired`, `components.headers.IdempotencyReplayed` y `components.responses.IdempotencyKeyReused` / `IdempotencyKeyInvalid` / `IdempotencyRequestInProgress` (en `spec/swagger_helper.rb`); cada endpoint idempotente los referencia con `$ref` (el primer endpoint real es la reserva del panel, `POST …/appointments/branches/:branch_id/appointments`; el concern también se prueba con una sonda que crea empresas: `spec/support/idempotency_probes.rb`).
- **Pendiente:** `reminder_dispatches` con clave única (ADR-0022) llega con notificaciones.

## Generación del contrato y del cliente TypeScript

```
specs de rswag (spec/api, packs/*/spec/api) ──bin/rails openapi:generate──▶ backend/openapi/v1.yaml
        └─ componentes: spec/swagger_helper.rb + packs/*/spec/openapi_components.rb          │
                                                                          pnpm api:generate (openapi-typescript)
                                                                                              ▼
                                                              frontend/packages/api-client/src/schema.d.ts
                                                              + openapi-fetch (cliente tipado) + ApiError + unwrap
                                                              + hooks de TanStack Query (M0.12, sobre `unwrap`)
```

- **Un spec de rswag por endpoint** (en `spec/api/` o `packs/<capa>/<pack>/spec/api/`): cada `response` declara su esquema y `run_test!` ejecuta la petición real y valida el cuerpo. Los errores usan `$ref` a los componentes reutilizables **`Problem`**, **`ValidationProblem`** (con `errors[]` de **`FieldError`**) y `PageInfo` (definidos en `spec/swagger_helper.rb`); cada pack aporta los suyos (`Organization`, `Company`, `Branch`) en `spec/openapi_components.rb`.
- **Generación determinista** (`lib/openapi/`): el formateador `Openapi::Formatter` (subclase del de rswag) escribe el documento con **claves ordenadas en todos los niveles**, sin símbolos YAML y sin ajuste de línea (el plegado de Psych no debe decidir si hay drift). Además corrige que rswag declara `produces` por operación y lo copia a todas las respuestas: se deja `application/json` en los éxitos y `application/problem+json` en los errores (≥ 400), para que el cliente no reciba uniones absurdas. `bin/rails openapi:generate` corre el formateador en modo `--dry-run` (no ejecuta peticiones) y exige el entorno test; lo hace solo.
- **Versiones fijadas:** rswag 2.17.0, alba 4.0.3, OpenAPI 3.0.3 (no 3.1: rswag valida con `json-schema`, que no entiende `type: [x, "null"]`), openapi-typescript 7.13.0, openapi-fetch 0.17.0.
- **`pnpm api:generate`** (desde `frontend/`) regenera `schema.d.ts` desde `backend/openapi/v1.yaml`. En Docker el contrato se monta de solo lectura en `/app/backend/openapi`. `bin/api-generate` regenera **ambos** pasos dentro de Docker.
- **TypeScript 6.0.3 en `packages/api-client`**: openapi-typescript usa la API programática de TypeScript (`ts.factory`), que TS 7 (compilador nativo) no expone; se comporta igual que el pin de `packages/config` (ver [10](10-infrastructure.md)). Volver a una sola versión cuando openapi-typescript soporte TS 7.
- El cliente (`createApiClient`) envía `credentials: "include"`. El backend ya exige `X-CSRF-Token` en las mutaciones (M0.07, [11](11-security.md#csrf-panel)); desde M0.12 el cliente lo envía solo en toda mutación (middleware de `createApiClient`; lo captura del cuerpo de `POST /auth/login` y de `GET /auth/session`, lo guarda en memoria y lo olvida al cerrar sesión o ante un 401; ver [08](08-frontend.md#csrf-y-hooks-en-ceibaapi-client)).
- **`ApiError { status, code, title, errors[], requestId, detail, type, instance, details }`:** `details` es el miembro de extensión del error que lo registra (o `undefined`); quien lo lee lo interpreta según el `code`. `unwrap(client.GET(...))` devuelve el cuerpo de éxito (tipado por el contrato) o lanza `ApiError`. Una respuesta que no es problem+json (un 502 del proxy) también es `ApiError` con `code: "http.<status>"`. `unwrap` es el `queryFn` natural de TanStack Query.
- **Check de drift** (`infra/scripts/check-api-contract.sh`, etapa `api-contract` de `bin/ci`, job `api-contract` de CI y check requerido en `branch-protection.sh`): regenera contrato y cliente, y falla si alguno difiere de lo versionado (compara contra una copia previa, no contra el índice de git, así funciona con cambios sin commitear). Sus casos están en `check-api-contract_test.sh`. Además, `spec/api/openapi_contract_spec.rb` falla si alguna ruta `/api/v1` no está documentada en `v1.yaml` (principio 3).
- **Criterio 5 (campo inexistente → `tsc` falla):** `test/type-safety.test.ts` ejecuta `tsc` de verdad sobre dos fixtures (el campo existente compila; `phone_number` falla con `TS2339`), y `test/types.typecheck.ts` lo deja permanente en `pnpm typecheck` con `@ts-expect-error` ("verde cuando falla"): si el cliente dejara de tipar, el error esperado desaparece y `tsc` falla con "Unused '@ts-expect-error'".

## Documentación

- **Swagger UI** en `/api/docs` y el contrato en `/api/docs/v1.yaml` (rswag-ui / rswag-api), solo en **desarrollo, test y staging**: `Api::Docs.enabled?` (verdadero en development/test, o con `API_DOCS_ENABLED=true`, que es como staging —`RAILS_ENV=production`— lo activa). En producción las rutas no existen.
- En producción, solo la documentación pública para integradores (cuando existan).

## Endpoints de organización, empresa y sucursal (M0.08)

En el pack `platform/access` (`Api::V1::Access::*`, rutas en `packs/platform/access/config/routes/access.rb`): `GET /api/v1/organizations`, `GET /api/v1/organizations/:id`, `GET .../organizations/:organization_id/companies[/:id]` y `GET .../companies/:company_id/branches[/:id]`; además `POST .../companies/:company_id/branches` crea una sucursal (`platform.branch.create`; la empresa sale de la ruta y la sucursal nace sin horario) y `PATCH .../companies/:company_id/branches/:id` edita su nombre, dirección y teléfono (`platform.branch.update`, M3.07): solo cambia lo enviado, `""` o `null` borran la dirección y el teléfono, el teléfono va en E.164 (si no, `422 tenancy.invalid` con el error en `phone_e164`); `time_zone` se rechaza con `422 tenancy.invalid` (`immutable` en `time_zone`), y una clave que `BranchUpdate` no declara, con el mismo `422` y el error en esa clave, porque los horarios y citas guardados se leen en ella. Sin `lock_version`: el último guardado gana. Audita `branch.updated` con el nombre antes y después y la lista de campos cambiados (nunca la dirección ni el teléfono); una edición que no cambia nada no se audita. Los listados usan `render_page` (paginación por cursor) y **solo devuelven lo que el principal puede leer**; `GET /organizations` devuelve un resumen (`OrganizationSummary`: `id`, `name`, `status`). Códigos: `401 auth.unauthenticated`, `404 resource.not_found` (no existe o no es visible para el principal: indistinguibles), `403 access.forbidden` (visible, pero la policy lo niega) y `403 access.organization_suspended`. El endpoint de ejemplo de M0.06 dejó de estar bajo el flag `open_organization_endpoint`, que se **eliminó**. Reglas completas en [04](04-access-control.md#del-request-al-recurso).

## Organizaciones y soporte (M4.01a2)

En el host del back-office (`/api/v1/platform/*`, todo fallo de acceso es el 404 uniforme):

| Método y ruta | Para qué |
| --- | --- |
| `GET/POST /platform/organizations`, `GET /platform/organizations/{id}` | Listar (búsqueda y estado, por cursor), dar de alta y ver |
| `GET /platform/slug_availability` | Enlace libre, ocupado o reservado, con sugerencias |
| `PUT /platform/organizations/{organization_id}/companies/{company_id}/modules/{key}` | Activar o desactivar un módulo |
| `POST/DELETE /platform/organizations/{organization_id}/suspension` | Suspender (con motivo) y reactivar |
| `GET/POST /platform/organizations/{organization_id}/support_grants`, `DELETE /platform/support_grants/{id}`, `POST /platform/support_grants/{id}/handoff` | Pedir, revocar y traspasar un acceso de soporte |

En el host del panel: `POST/GET/DELETE /support/session` (canjea el código de un solo uso, muestra y cierra la sesión) y
`POST /support/customers/{customer_id}/contact` (revela los campos pedidos y lo audita). El resto de la API se lee con la
cabecera `X-Ceiba-Support-Grant` además de la cookie de soporte.

Códigos nuevos: `platform.support_grant_expired` (403), `platform.support_read_only` (403),
`platform.organization_suspended` (409), `platform.support_fields_invalid` (422) y `appointments.organization_suspended`
(422, al reprogramar desde «Mi cita»).

## Métricas de los pilotos (M4.06b)

En el host del back-office, con el límite de reportes compartido (30 por minuto y persona):

| Método y ruta | Para qué |
| --- | --- |
| `GET /platform/metrics?period=4_weeks\|8_weeks\|since_signup` | Totales y una fila por negocio activo con al menos una semana completa |
| `GET /platform/organizations/{organization_id}/metrics?period=…` | Un negocio, semana a semana (404 si está suspendido) |
| `PUT` / `DELETE /platform/organizations/{organization_id}/no_show_baseline` | Guardar o quitar el % de ausencias antes de Ceiba (0 a 100); el alta lo acepta en `organization.baseline_no_show_percent` |

Definiciones. Semanas completas de lunes a domingo, en la hora del negocio, desde su alta.

- **Ausencias:** `no_show` sobre citas terminadas (`completed` y `no_show`), por la semana en que empezaban. Con menos de 20
  terminadas no se compara con el dato inicial.
- **Citas creadas:** reservas originales por fecha de creación, canceladas incluidas; una reprogramación no suma.
- **En línea:** las creadas que nacieron en la reserva pública.
- **Recordatorios:** cada cita cuenta una vez, aunque se haya movido (la cadena de la reprogramación es una sola), en la semana de
  su primer recordatorio enviado por cualquier canal; confirmada si el cliente confirmó en cualquier eslabón.
- **Equipo activo:** personas por día, promediadas sobre los días con dato.

Un porcentaje o promedio sin nada que dividir es `null`, nunca cero.

## Invitaciones y equipo (M4.01b)

| Método y ruta | Para qué |
| --- | --- |
| `GET /invitations/{token}`, `POST /invitations/{token}/accept` | Ver y aceptar (anónimos o con la sesión del mismo correo) |
| `POST /invitations/{token}/accept/totp`, `…/totp/confirmation` | 2FA del dueño antes de tomar la organización |
| `GET /organizations/{organization_id}/members` | Equipo, invitaciones pendientes y qué puede dar quien mira |
| `POST /organizations/{organization_id}/invitations`, `…/{id}/resend`, `DELETE …/{id}` | Invitar, reenviar y revocar |
| `PATCH/DELETE /organizations/{organization_id}/memberships/{id}` | Cambiar rol y quitar un acceso |
| `POST /organizations/{organization_id}/ownership_transfer` | Transferir la propiedad |
| `POST /auth/totp`, `POST /auth/totp/confirmation` | Activar el 2FA de la cuenta (pide la contraseña) |
| `POST /platform/organizations/{organization_id}/owner_invitation/resend`, `DELETE …/owner_invitation` | Back-office: reenviar o revocar la del dueño |

El alta (`POST /platform/organizations`) acepta `owner: { full_name, email }` y el listado, `owner_invitation=unaccepted`.

Códigos nuevos: `invitation.not_found` (404, igual para un token inventado y una organización inventada),
`invitation.expired|revoked|accepted` (410), `invitation.account_exists|email_mismatch|owner_exists|already_pending|not_pending|busy`
y `membership.exists` (409), `membership.owner_locked` (422), `auth.password_invalid|totp_invalid|totp_not_enrolled` (422) y
`auth.totp_already_enabled` (409).

## Autenticación en la API (M0.07)

- `Api::BaseController` incluye `Api::Authentication`: **deny by default**. Un controlador que hereda de él sin hacer nada exige sesión; para ser público declara `skip_authentication!` (con un comentario del porqué) **y** se añade a la allowlist de `spec/requests/api/authentication_spec.rb`. Ese spec recorre todas las rutas del router sin sesión y exige `401`.
- Las mutaciones (`POST`/`PUT`/`PATCH`/`DELETE`) con sesión exigen `X-CSRF-Token` (el `csrf_token` de `POST /auth/login` o `GET /auth/session`) y, si llega `Origin`, que sea el propio. Detalle y razones en [11](11-security.md#csrf-panel).
- Endpoints `auth` documentados en el contrato con el esquema de seguridad `cookieAuth` (`apiKey` en cookie) y el parámetro de cabecera `X-CSRF-Token`. En los specs de rswag, el login es el real (`sign_in`, `spec/support/authentication_helpers.rb`): la cookie viaja por el jar de la sesión de integración, no se simula.
- `Current.session` (`Identity::CurrentSession`) y `Current.principal` (`Identity::Principal::User`) quedan fijados en las acciones autenticadas.

## Claves de API (M4.02b)

- Gestión con sesión: `GET`/`POST /api/v1/organizations/{organization_id}/api_keys`, `DELETE .../api_keys/{id}` y
  `POST .../api_keys/{id}/rotation`. Solo crear y rotar devuelven `token`.
- Uso: `Authorization: Bearer <token>`, sin `X-CSRF-Token`. La cita sale en su forma reducida (sin `customer_id`,
  `customer_name` ni `notes`) y el alcance de idempotencia es `api_key:<id>`.
- La superficie abierta y sus reglas están en [11](11-security.md#api-keys) y en
  [ADR-0051](../adr/0051-claves-de-api-por-declaracion-expresa-y-sin-datos-de-clientes.md).

## Marca de la empresa (M2.04)

- `GET` y `PATCH /api/v1/organizations/:organization_id/companies/:company_id/branding` (permiso `platform.branding.update`): el `PATCH` es `multipart/form-data` (textos, colores `#RRGGBB`, `font_choice`, y los archivos `logo`, `banner` y `favicon`; `remove[]` quita adjuntos; un campo vacío vuelve al default). Errores `422` con `errors[]` por campo (`invalid_file_type`, `file_too_large`, `image_too_large`, `invalid`, `inclusion`, `too_long`). Todo o nada: archivos y campos se validan antes de guardar.
- `GET /api/public/v1/c/:slug/branding`: anónimo, con `ETag` y `Cache-Control: public, no-cache`. Los campos sin personalizar son `null`; `assets` trae por imagen las URLs de sus variantes (`logo`: `x1`, `x2`; `banner`: `wide`, `standard`; `favicon`: `icon32`, `icon180`) o `null`.
- Las URLs de `assets` apuntan a `/api/storage/representations/proxy/…` (no es JSON, por eso no está en el contrato OpenAPI). Ver [ADR-0039](../adr/0039-archivos-de-branding-y-rutas-de-activestorage.md).

## Contacto del profesional y categoría del servicio (M2.07)

- **`ProfessionalDetail`** = `Professional` + `phone` y `email`, ambos `string | null`. Lo devuelven solo el `show` de
  empresa (`GET …/companies/:company_id/professionals/:professional_id`) y las respuestas de `POST` y `PATCH`. Son `null`
  para quien no tiene `appointments.professional.manage` ([04](04-access-control.md#matriz-de-permisos-versión-corregida)).
- **`Professional`** (listado, `show_in_branch`, asignaciones y `PUT …/services`) no cambia: no tiene las claves de contacto.
- `POST`/`PATCH` aceptan `phone` (cualquier formato local; se guarda en E.164) y `email`; vacíos se guardan `null`. Errores
  `422` en `phone` (`invalid`) y `email` (`invalid`, `too_long`).
- **`Service.category`**: `string | null`, hasta 60 caracteres, recortada; vacía es `null`. Se escribe en `POST`/`PATCH`
  de servicios. No hay endpoint de categorías: el panel las sugiere a partir de los servicios cargados.

## Cifras del cliente y overrides de toda la empresa (M2.08)

- **`GET /api/v1/organizations/:organization_id/companies/:company_id/appointments/branches/:branch_id/customers/:customer_id/appointment_stats`**
  → `{ data: { total, attended, no_show, last_visit_at, upcoming, past } }` (`CustomerAppointmentStats`). Solo las citas de la sucursal de la
  ruta; exige `appointments.appointment.read` ahí, igual que el historial, y un cliente de otra empresa es `404`. `total`
  excluye las `rescheduled` (la cita nueva ya cuenta), `attended` = `completed` + `checked_in`, `no_show` = `no_show` y
  `last_visit_at` es la más reciente de las asistidas (`null` si no hay). `upcoming` = `scheduled` o `confirmed` con
  `starts_at` posterior a este instante; `past` = el resto de `total` (todo lo que no es próxima ni `rescheduled`, también una
  `checked_in` futura o una cita exactamente en este instante), así que `upcoming + past = total`. Un solo agregado
  `COUNT(*) FILTER (…)` + `MAX(starts_at) FILTER (…)`, sin datos personales.
- **`GET …/branches/:branch_id/customers/:customer_id/appointments`** (historial) acepta `when` = `upcoming` | `past`.
  Con `upcoming` lista las próximas por `starts_at` ascendente; con `past`, las pasadas descendente y sin las `rescheduled`;
  sin `when` es el historial completo de siempre (descendente, con las `rescheduled`). La regla es la misma de las cifras
  (scopes `upcoming_at`/`past_at` del modelo), de modo que cada lista tiene exactamente `upcoming` o `past` elementos. Un
  `when` vacío, repetido o distinto de los dos valores responde `400` (`request.bad_request`); `403` y `404` como antes.
- **`GET /api/v1/organizations/:organization_id/companies/:company_id/appointments/service_overrides`** → página de
  `ServiceOverride` (mismo serializer y mismos filtros que el listado por sucursal: sin servicios archivados, paginado por
  cursor). Exige `appointments.service.read` a alcance de empresa y devuelve **solo** los overrides de las sucursales donde
  el principal ya lo tiene a alcance de sucursal: es la unión de `GET …/branches/:branch_id/service_overrides`, así que no
  amplía el acceso de nadie. Sin ninguna sucursal legible responde `403 access.forbidden`.

## Resumen de citas (M4.06)

`GET …/companies/:company_id/appointments/summary` y `GET …/appointments/branches/:branch_id/summary`, con `period`
(`month` por defecto, `quarter` o `year`) y `date` (cualquier día del periodo; por defecto, hoy). Exigen
`appointments.appointment.count`. La ruta de empresa suma solo las sucursales donde la persona puede contar: ningún parámetro
amplía el alcance. Un valor inválido o repetido, un periodo futuro o anterior a 2000 → 400 `request.bad_request`.

| Cifra | Definición |
| --- | --- |
| Atendidas | citas `completed` (`checked_in` no cuenta) |
| Ausencias | `no_show` sobre `completed` + `no_show`, con un decimal; `null` sin ninguna |
| Reservas en línea | citas sin canceladas ni reprogramadas cuya **reserva original** fue pública (una cita movida conserva el origen de la primera); `null` sin citas |
| Ingresos | suma de los precios copiados en las citas completadas al reservar, entero en la moneda de la empresa |

- Los límites de mes, trimestre y año son medianoche en la **zona de la empresa**
  ([`09`](09-data-conventions.md#tiempo)); «hoy» usa la zona de la sucursal.
- Un periodo en curso se compara con el **mismo tramo** del anterior (mismo día y hora; si ese día no existe, hasta el
  primer día del mes siguiente). Un periodo cerrado, completo contra completo. `comparison.figures` es `null` si ese tramo no
  tuvo citas.
- Una cita sin cerrar cuenta como reserva pero no como atendida: un periodo en curso puede salir bajo frente al anterior.
- La respuesta no lleva ningún dato de clientes.

Un periodo en curso llega hasta ahora por la hora programada de la cita: una completada antes de su hora cuenta cuando esa
hora pasa.

## Cómo agregar un endpoint

1. Controlador `Api::V1::<Pack>::XController < Api::BaseController` en el pack (exige sesión **y autorización** por defecto: cada acción debe llamar a `authorize` y cada `index` a `policy_scope`, o falla en test; si el recurso cuelga de `organizations/:organization_id/...` el contexto se resuelve y valida solo; una acción que no autoriza declara `skip_authorization!(reason:)`; solo si DEBE ser público, `skip_authentication!` comentado y en la allowlist del spec; ver más abajo), con su archivo de rutas en el pack (`packs/<capa>/<pack>/config/routes/<pack>.rb`, montado con `draw(:<pack>)` bajo `/api/v1` en `config/routes.rb`).
2. Un serializer por representación (`Api::Serializer`); listados con `render_page`.
3. Errores de dominio nuevos: `Api::ErrorRegistry.register` en el initializer del pack + título en su locale.
4. Spec de rswag en `spec/api/` del pack (200 y los errores con `$ref` a `Problem`/`ValidationProblem`; `security [ { cookieAuth: [] } ]`, `sign_in` y, en mutaciones, el parámetro `X-CSRF-Token`); esquemas nuevos en `spec/openapi_components.rb` del pack.
5. `bin/api-generate` y versionar `backend/openapi/v1.yaml` y `schema.d.ts`. Si lo olvidas, `bin/ci api-contract` (y CI) fallan.

### Módulos y contexto (M0.09)

`GET /api/v1/me` y los endpoints de módulos de una empresa están descritos en [05](05-module-system.md#api). Una consecuencia de las convenciones: **las mutaciones no admiten query string**, así que el filtro de sucursal de los settings es parte de la ruta (`…/branches/:branch_id/modules/:key/settings`). Un módulo inactivo responde `404 resource.not_found` en sus rutas, indistinguible de un recurso inexistente.
