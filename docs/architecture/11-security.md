# 11 — Seguridad

> Migrado y corregido desde `plans/plan-ecosistema-modular-seguridad.md`. Decisiones: [ADR-0016](../adr/0016-credenciales-por-superficie.md), [ADR-0017](../adr/0017-sesiones-en-bd-sin-devise.md), [ADR-0027](../adr/0027-rate-limiting-en-dos-capas.md). Hitos: M0.07, M0.13, M4.02, M4.03.

## Principios

1. **Deny by default.** Toda ruta exige autenticación y autorización salvo una allowlist explícita y comentada.
2. **Autenticación, tenancy y autorización son capas distintas** ([04](04-access-control.md)).
3. **API-first no es JWT-first.** Cada superficie elige su credencial.
4. **Lo que oculta el frontend no es control de acceso.**
5. **Fallar cerrado y claro:** `401`, `403`, `404`, `409`, `422`, `429`; nunca un `500` por una regla de negocio.
6. **Revocabilidad antes que conveniencia:** toda credencial puede invalidarse sin desplegar.

## Credenciales por superficie

| Superficie | Credencial | CSRF | Clave de rate limit |
| --- | --- | --- | --- |
| Panel (SPA, mismo origen) | Cookie de sesión `httpOnly`, respaldada en BD | Token CSRF + `SameSite=Lax` + validación de `Origin` | IP (Rack::Attack); `user_id` (Rails `rate_limit`) |
| Reserva pública | Ninguna | N/A (sin cookie de sesión) | IP + slug |
| Gestionar cita desde un mensaje | Token firmado de un uso | N/A | token / IP |
| Integraciones | API key opaca (`Bearer`); con ella no se lee ninguna cookie ([ADR-0051](../adr/0051-claves-de-api-por-declaracion-expresa-y-sin-datos-de-clientes.md)) | N/A | `api_key_id` (Rails `rate_limit`) |
| Webhook de WhatsApp | HMAC `X-Hub-Signature-256` | N/A | fuente |
| Back-office (`admin.<dominio>`, M4.01a1) | Cookie `ceiba_platform_session` de `PlatformStaff` (tabla `platform_sessions`) + 2FA TOTP obligatorio; `404` a quien no es staff | Token CSRF propio (HMAC de la sesión de staff) + `Origin` exclusivo (`BACKOFFICE_ORIGIN`). `SameSite=Lax` no separa `app.` de `admin.`: son el mismo *site* | IP + correo de staff (login y MFA) |
| Soporte en el panel (M4.01a2) | Cookie `ceiba_support_session` de un solo grant, obtenida con un código de un solo uso, más el header `X-Ceiba-Support-Grant`; solo lectura ([ADR-0050](../adr/0050-back-office-como-app-aparte-en-su-propio-subdominio.md)) | Token CSRF propio + `Origin` del panel | IP: el canje del código cae bajo el límite general (el código tiene 256 bits y dura 60 s) |
| Jobs | `Principal::System` | — | — |
| App móvil (futuro) | JWT corto + refresh rotativo | N/A | `user_id` |

**JWT no entra** hasta que exista una app móvil real (receta abajo).

## Sesiones del panel

> **Implementado en M0.07** (`packs/platform/identity`, `Api::Authentication`, `Api::SessionCookie`). Sin Devise ([ADR-0017](../adr/0017-sesiones-en-bd-sin-devise.md)).

- Partimos del **generador de autenticación de Rails 8** (`has_secure_password` + modelo `Session` en BD), adaptado a packs: `Identity::User` (global, ADR-0028) e `Identity::Session`. Lo que cambió respecto del generador: namespace del pack, API JSON en lugar de vistas, token **guardado como digest**, expiraciones, rotación, CSRF y `Current` con el principal.
- `sessions(id, user_id, token_digest UNIQUE, ip inet, user_agent, last_seen_at, expires_at, revoked_at, created_at, updated_at)`.
- **Token:** `SecureRandom.urlsafe_base64(32)` (256 bits). Solo existe en claro en la cookie del navegador y en el resultado de `Identity::Authenticate`; la BD guarda `SHA-256(token)` (hex). SHA-256 y no bcrypt porque el token tiene entropía de sobra: no hay nada que adivinar por fuerza bruta, y la búsqueda es por igualdad sobre un índice único.
- Vigencia: **inactividad 12 h** (`last_seen_at`) y **absoluta 7 días** (`expires_at`, no se extiende con la actividad). `last_seen_at` se actualiza con un throttle de 1 min por sesión. Una sesión vale si no está revocada, `expires_at > ahora` y `last_seen_at > ahora - 12 h` (`Identity::Session.active`).
- **Cookie** (`Api::SessionCookie`): `HttpOnly`, `SameSite=Lax`, `Path=/`, sin `Domain`, `expires` = caducidad absoluta. `Secure` y prefijo `__Host-` (`__Host-ceiba_session`) con `config.x.auth.secure_cookies`, que es `true` en `RAILS_ENV=production` (producción **y** staging, ADR-0013); en desarrollo y test es `ceiba_session` sin `Secure` (se sirve por HTTP). Rails no escribe una cookie `Secure` en una request HTTP plana.
- **Rails en modo API no trae el middleware de cookies:** `config/initializers/authentication.rb` añade `ActionDispatch::Cookies` explícitamente (y `Api::Authentication` incluye `ActionController::Cookies`). La sesión y el flash de Rails siguen fuera; `spec/config/authentication_config_spec.rb` lo vigila.
- **Rotación:** `Identity::Authenticate` emite SIEMPRE un token nuevo y revoca la sesión que el navegador traía (aunque fuera de otro usuario): un token fijado antes del login no sirve después (fijación de sesión). Con credenciales erróneas no se revoca nada. La rotación al elevar privilegios: en el back-office, verificar el TOTP rota el token de la sesión de staff (M4.01a1); en el panel, al pedir el 2FA en el login (M4.02).
- "Cerrar sesión en todos los dispositivos" = `revoked_at` en todas las sesiones del usuario (`DELETE /api/v1/auth/sessions`); `DELETE /api/v1/auth/logout` revoca solo la actual. Ambos borran la cookie.
- **Principal:** la sesión entrega `Identity::Principal::User(id, email, full_name)` (solo identidad); desde M0.08 `Access::Authorization` lo envuelve en `Access::Principal::User` (memberships y `can?(permission, scope)`) y ese es el `Current.principal` que ve el resto de la request. `Current.session` sigue siendo la `Identity::CurrentSession`. Ver [04](04-access-control.md#implementación-m008).

### Endpoints

| Endpoint | Auth | Qué hace |
| --- | --- | --- |
| `POST /api/v1/auth/login` | Pública (Origin validado) | `{ email, password }` → `200 { data: { user, csrf_token, expires_at } }` + cookie. Credenciales inválidas → `401 auth.invalid_credentials` |
| `GET /api/v1/auth/session` | Sesión | Misma representación que el login (la SPA lo llama al arrancar para recuperar el token CSRF). Sin sesión → `401 auth.unauthenticated` |
| `DELETE /api/v1/auth/logout` | Sesión + CSRF | Revoca la sesión actual → `204` |
| `DELETE /api/v1/auth/sessions` | Sesión + CSRF | Revoca todas las sesiones del usuario → `204` |

### Segundo paso, bloqueo y restablecimiento (M4.02)

- **Segundo paso.** Con la contraseña correcta, quien tiene 2FA activo o está obligado a tenerlo (`org_owner`, `org_admin`) recibe `202 { step: "verify" | "enroll", csrf_token, expires_at }` y una cookie de **ingreso pendiente** (tabla `pending_sign_ins`, 10 min, un uso, su propio token CSRF). No es una sesión: solo sirve para `POST`/`DELETE /auth/second-factor` y `/auth/second-factor/enrollment[/confirmation]`. Al acertar se emite el token de la sesión. El código se pide en cada ingreso y sus intentos se cuentan por cuenta.
- **Bloqueo progresivo** (`sign_in_lockouts`, por digest del correo): cada 5 fallos, 1, 5 y 15 min; se olvida a las 24 h. Responde `429 auth.locked` con `Retry-After`, igual exista o no la cuenta y también con la contraseña correcta. El operador no entra: tiene sus propios límites y 2FA.
- **Restablecer** (`password_resets`): `POST /auth/password-resets` responde `202` siempre y encola el mismo trabajo haya cuenta o no. El enlace lleva el token en el **fragmento** (`/restablecer#…`), dura 1 h, sirve una vez y la base solo guarda su digest. Como mucho 3 correos por hora y cuenta, sin avisarlo. `…/lookup` dice de qué cuenta es sin gastarlo. `…/confirmation` cambia la contraseña, gasta todos los enlaces, revoca sesiones e ingresos pendientes, abre 10 min sin bloqueo para esa cuenta y sin el límite por correo (el límite por IP se mantiene), y **no abre sesión**.
- **Retención.** Una limpieza diaria (`Identity::PurgeExpiredJob`, 03:47 UTC) borra lo que venció hace más de **7 días**, y solo en `sign_in_lockouts`, `pending_sign_ins` y `password_resets`. Los ingresos pendientes y los enlaces se cuentan desde `expires_at`, usados o no. Un bloqueo no tiene vencimiento propio: cuenta la última de `last_failure_at`, `locked_until` y `grace_until` (sin ninguna, `updated_at`), y el `DELETE` la vuelve a comprobar para no borrar un fallo que entra a la vez.
- **Excepción al outbox** ([ADR-0009](../adr/0009-sidekiq-con-outbox.md)): el secreto del enlace nace en el job y no pasa por Redis ni por el outbox; el envío silencia el log de ActionMailer.
- **Contraseñas filtradas:** al definirlas se consulta HIBP enviando solo los 5 primeros caracteres del SHA-1. Si el servicio no responde en 1 s, se acepta y queda `breached_password.unavailable` en el log. Desactivado en desarrollo.
- **Recuperar un 2FA perdido:** [guía](../playbooks/recuperar-2fa.md).

### Deny by default (M0.07)

`Api::BaseController` incluye `Api::Authentication`: **todo controlador de la API exige sesión** (`before_action :authenticate!`) salvo que declare `skip_authentication!` (con un comentario del porqué). El spec `spec/requests/api/authentication_spec.rb` **recorre todas las rutas del router**, llama sin sesión y exige `401` salvo la allowlist de abajo: una ruta nueva que nadie marcó como pública pasa con `401`, y una que quede abierta por descuido rompe el spec. La allowlist no puede quedar obsoleta (cada entrada debe ser una ruta real).

| Ruta pública | Por qué |
| --- | --- |
| `GET /api/health`, `GET /api/ready` | Sondas de Docker/proxy; no heredan de `Api::BaseController` y no devuelven datos |
| `POST /api/v1/auth/login` | Es la puerta de entrada. Protegida por la validación de Origin y por el rate limit de Rack::Attack (reglas 2 y 3, M0.13) |
| `/api/v1/auth/second-factor…` | El segundo paso del ingreso: lo autentica la cookie del ingreso pendiente, con su CSRF |
| `/api/v1/auth/password-resets`, `…/lookup`, `…/confirmation` | Quien olvidó la contraseña no puede entrar; la capacidad es el token del enlace |
| `GET /api/public/v1/c/:slug/branding` | Marca pública de la empresa (colores, textos y URLs de imágenes): la ve la página de reserva. Anónima por diseño, 404 uniforme (slug inexistente, organización suspendida, empresa inactiva), `ETag` y `Cache-Control: public, no-cache`. La limita Rack::Attack (catch-all) |
| `GET /api/public/v1/c/:slug` | Página de reserva (M3.02): empresa, marca, sucursales con horario y overrides, servicios y profesionales reservables, sin datos de clientes ni contactos de profesionales. Con la reserva pública apagada responde la empresa y sus sucursales (para llamar). 404 uniforme, `ETag` por digest del cuerpo. Regla 5 |
| `GET /api/public/v1/c/:slug/availability` | Huecos libres (M1.04), sin nombres ni datos de citas; 404 uniforme para toda puerta cerrada. Regla 5 |
| `POST /api/public/v1/c/:slug/appointments` | Reserva pública (M3.02): `Idempotency-Key` obligatoria; busca o crea el cliente por teléfono sin revelar si existía (valida los datos ANTES de buscarlo y la respuesta no lleva ningún dato del cliente); todo error que describa el catálogo es el 404 uniforme. Se registra con el actor `system` y `source = public_booking`. Regla 6 |
| `/api/public/v1/c/:slug/manage/:token` (`GET`, `GET availability`, `POST cancellation`, `POST reschedule`, `PUT`/`DELETE reminders/:channel`) | Mi cita (M3.04): la capacidad es el token del enlace firmado (ver «Enlaces firmados»). Todo enlace que no sirve, de otra empresa o con otro slug es el 404 uniforme `public_link.invalid`; las escrituras exigen `Idempotency-Key`. Regla 11 |
| `GET /api/storage/representations/proxy/…` | Variantes ya renderizadas de las imágenes de la marca ([ADR-0039](../adr/0039-archivos-de-branding-y-rutas-de-activestorage.md)). La URL firmada es la capacidad; nunca procesa ni escribe; no hay ruta para el original. Limitada a 300/min por IP |
| `/api/docs` | Swagger UI y contrato; solo existen en desarrollo, test y staging (`Api::Docs.enabled?`) |

Decisiones tomadas en M0.07:

- **El endpoint `GET /api/v1/organizations/:id`** exige sesión y, desde M0.08, el permiso `platform.organization.read` en una organización donde el usuario tiene membership; el flag temporal `open_organization_endpoint` se eliminó.
- **Active Storage no dibuja sus rutas** (`config.active_storage.draw_routes = false`): sus subidas directas (`POST /rails/active_storage/direct_uploads`) no pasan por `Api::BaseController` y habrían quedado abiertas sin sesión. Desde M2.04 (branding, [ADR-0039](../adr/0039-archivos-de-branding-y-rutas-de-activestorage.md)) los archivos entran solo por el `PATCH` autenticado de la marca y la **única** ruta de Active Storage es el `GET` del proxy de variantes bajo `/api/storage` (dibujada a mano, anónima, sin procesar ni escribir). `authentication_spec` vigila que ninguna otra exista.

## CSRF (panel)

> **Implementado en M0.07** (`Api::Authentication`, `Identity::CurrentSession`).

- Rails en modo API no trae protección CSRF: se implementa en `Api::Authentication`, para todo controlador de la API.
- **Token ligado a la sesión:** `HMAC-SHA256(clave derivada de secret_key_base, id de la sesión)` en hex. Sin estado en BD, distinto en cada sesión, rota con el login, no contiene el token de la cookie ni su digest. Se compara en tiempo constante.
- **Cómo lo obtiene la SPA (desvío de lo que decía este documento):** el cuerpo de `POST /auth/login` y de `GET /auth/session` trae `csrf_token`. Se eligió esto y no `/api/v1/me` (todavía no existe: M0.09) ni una cookie legible no-`httpOnly` (una cookie más que gestionar sin ganar nada: con un XSS caen el token y la sesión por igual). La SPA lo guarda **en memoria** (no en `localStorage`), lo recupera con `GET /auth/session` al recargar y lo envía en `X-CSRF-Token` en **toda mutación** (POST, PUT, PATCH, DELETE). Cuando exista `/me` podrá repetirlo, pero la fuente es la sesión.
- **Sin token (o con uno incorrecto) en una mutación con sesión → `403 auth.csrf_invalid`.** Las lecturas (GET/HEAD/OPTIONS) no lo exigen.
- **Origin:** en toda mutación, si llega `Origin` (o, sin él, `Referer`) debe ser **exactamente** uno de los orígenes de `config.x.auth.allowed_origins` (esquema + host + puerto). **No se compara con `request.base_url`**: este sale de `Host`/`X-Forwarded-Host`, que un cliente que llegue directo al puerto de la app puede falsificar (con `X-Forwarded-Host: evil.test` y `Origin: evil.test` habría pasado). La lista viene de la variable `APP_ORIGINS` (orígenes separados por comas; **obligatoria en producción y staging**); sin ella, en desarrollo es `http://localhost:<PUBLIC_PORT|8080>` (el proxy de compose) y en test `http://www.example.com`. En producción sin `APP_ORIGINS` la lista queda vacía y toda mutación con `Origin` se rechaza (**falla cerrado**). `Origin: null`, otro esquema o puerto, un host que solo contiene el propio o un `Referer` ilegible → `403 auth.origin_forbidden`. Sin ninguno de los dos (curl, clientes que no son navegadores) no se rechaza por Origin: una mutación autenticada igual necesita el token. Un navegador **siempre** envía `Origin` en un POST/DELETE. `config.hosts` (rechazar `Host` desconocidos) se deriva de `APP_ORIGINS` en producción y staging (M0.13, ver [10 §Proxy y red](10-infrastructure.md)).
- **Formato de las mutaciones (`ApiRequestGuard`, middleware en `config/middleware/`):** antes de que Rails parsee, enrute o registre nada, toda mutación (POST/PUT/PATCH/DELETE) bajo `/api` debe (1) traer el cuerpo, si lo hay, como `application/json` (`415 request.unsupported_media_type`) y (2) **no traer parámetros en la query string** (`400 request.query_not_allowed`): los secretos no deben viajar en la URL (proxies, historial) y el login no puede abrirse con `?email=…&password=…`. Un formulario HTML de otro sitio solo puede enviar tipos "simples", así que (1) cierra, junto con SameSite, Origin y el token, la vía del POST cross-site sin preflight. Una mutación sin cuerpo ni query (logout) pasa. Las lecturas no se tocan. **Única excepción (M2.04):** `multipart/form-data` en `PATCH /api/v1/organizations/:o/companies/:c/branding` (los archivos de la marca no viajan en JSON). No debilita (1): un formulario HTML de otro sitio solo puede enviar `GET` o `POST`, nunca `PATCH`, y un `fetch` `PATCH` cross-origin exige un preflight que la API no concede; siguen Origin, `SameSite` y el token CSRF. Cualquier otro método, ruta o tipo sigue en `415`, y la query string sigue prohibida también ahí. Ese cuerpo se acota en tres capas con el mismo tope de 8 MiB (la suma de los límites por imagen más margen): Caddy y Puma (`http_content_length_limit`, que también cubre `Transfer-Encoding: chunked`) lo cortan antes de almacenarlo, y `ApiRequestGuard` lo vuelve a aplicar con `413 request.too_large` una vez que Puma entregó la petición, antes de que Rack parsee el multipart (el middleware por sí solo no evita que Puma almacene el cuerpo). La línea de log de la petición no vuelca el binario (cubierto por un spec que captura el log). No hay más allowlist: si un hito necesita query en una mutación o un cuerpo no JSON, se añade aquí con su justificación.
- **Fuga en logs (cerrada):** un cuerpo JSON SIN `Content-Type` lo parsea Rack como formulario y la línea `Parameters:` de Rails lo registraba como *clave* (el filtro de parámetros solo oculta valores), con la contraseña en claro. Al rechazarse en el middleware, el controlador no se ejecuta y esa línea nunca se escribe; `filtered_path` ya filtra la query de la línea `Started`. Cubierto por specs que capturan el log. Un cuerpo JSON correcto sigue filtrando por `filter_parameters`.
- **Orden de los filtros:** Origin (403) → autenticación (401) → token CSRF (403). Una mutación sin sesión responde 401, no 403.
- **Login:** no lleva token (todavía no hay sesión) pero sí la validación de Origin, que frena el "login CSRF" (iniciar la sesión de la víctima en la cuenta del atacante); `SameSite=Lax` tampoco envía cookies en POST entre sitios.
- Las requests con API key (`Authorization: Bearer`) **no** usan cookie, así que no aplica CSRF (M4.02b).
- **Cliente (M0.12):** `packages/api-client` envía `X-CSRF-Token` en toda mutación, captura el token de `POST /auth/login` y de `GET /auth/session` (que el panel llama al arrancar), lo guarda en memoria y lo olvida al cerrar sesión o ante un 401. Probado con MSW (`test/csrf.test.ts`) y de punta a punta en el E2E (logout con `DELETE` + token).

## Contraseñas y 2FA

- Mínimo 12 caracteres, sin reglas de complejidad ni rotación forzada; rechazo contra HIBP (k-anonymity).
- **2FA TOTP** (`rotp`, ±1 paso, anti-repetición por paso usado; QR en SVG generado en el servidor con `rqrcode`) obligatorio para `org_owner`, `org_admin` y `PlatformStaff`; opcional para el resto. 8 códigos de respaldo de un uso (10 caracteres), guardados como digest. Primitivas `Identity::Totp` e `Identity::BackupCodes` ([ADR-0049](../adr/0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md)):
  - **staff:** obligatorio desde M4.01a1, con login en dos pasos (sesión pendiente de verificación de 10 min; la completa caduca por 30 min de inactividad o 12 h absolutas) y activación en el primer login;
  - **dueño:** lo activa al aceptar su invitación (M4.01b; tablas `user_totp_credentials` y `user_backup_codes`, sin tocar `users`);
  - **cualquier usuario:** puede activarlo desde el panel (con su contraseña actual) y lo necesita para transferir la propiedad;
  - **`org_owner` y `org_admin` en el login del panel:** obligatorio desde M4.02 (ver «Segundo paso, bloqueo y restablecimiento»).
- Bloqueo progresivo por cuenta (1, 5 y 15 min…), además del límite por IP.
- Respuesta idéntica en login y en reset de contraseña, exista o no la cuenta. **Login (M0.07):** correo inexistente y contraseña errónea dan el mismo `401 auth.invalid_credentials`, mismo cuerpo (solo cambia `request_id`, que es por petición), sin cookie. `User.authenticate_by` calcula bcrypt también cuando la cuenta no existe, así el tiempo no delata las cuentas (`Identity::Authenticate`; un spec exige que `BCrypt::Engine.hash_secret` se ejecute en ambos caminos). Un valor que no es texto (hash en el JSON) → `400`.
- **Contraseña (M0.07):** `has_secure_password` (bcrypt 3.1.22 fijado), mínimo 12 y máximo 72 bytes (límite de bcrypt, validado por Rails); sin reglas de complejidad. Correo normalizado (`strip` + minúsculas) y `citext` único. HIBP desde M4.02. **Invitaciones (M4.01b):** el correo invitado se normaliza con `unicode_normalize(:nfkc)`, `strip` y minúsculas, y se rechazan espacios y controles Unicode (`Access::InvitationEmail`); la normalización de `users` no cambió.
- **Contraseñas de demo (seeds):** `ceiba-demo-2026` en desarrollo y test (pública y documentada aquí; nunca real). En `RAILS_ENV=production` (producción y staging) los seeds **no crean usuarios** salvo que se defina `SEED_DEMO_PASSWORD`. Los correos usan el dominio reservado `.test`.
- Todos los eventos de autenticación (login correcto o fallido, bloqueo, 2FA, reset, revocación) quedan en la auditoría. **Desvío (M0.11): van a `auth_audit_events`, una tabla GLOBAL hermana de `audit_events`**, no a `audit_events` ([ver Auditoría](#auditoría-append-only-m011)).

## Auditoría append-only (M0.11)

> Código: pack `platform/audit`. Decisión: [ADR-0022](../adr/0022-auditoria-append-only-e-idempotencia.md) (ampliada).

| Tabla | Alcance | Qué registra |
| --- | --- | --- |
| `audit_events` | **tenant** (`organization_id`, política `tenant_isolation`) | Acciones de negocio de una organización: `Audit.record(action:, subject:, before:, after:, metadata:)` |
| `auth_audit_events` | **global** (sin organización) | Identidad: `auth.login_succeeded`, `auth.login_failed`, `auth.logout`, `auth.sessions_revoked` (`Audit.record_auth`) |
| `platform_audit_events` | **global** (`organization_id` opcional, exenta del guardián de tablas tenant con su motivo; M4.01a1) | Operador de plataforma: login y 2FA del staff, grants de soporte, `support.viewed` y `support.pii_revealed` (`Audit.record_platform`). Se escribe en su propia transacción, antes del contexto de solo lectura del soporte, y falla cerrado. Lo que el staff escribe en una organización va a `audit_events` de esa organización con `actor_type = platform_staff` |

- **Por qué dos tablas (decisión de M0.11):** `users` y `sessions` son globales (ADR-0028), un login fallido con un correo sin cuenta no pertenece a ninguna organización, y todavía no hay memberships que digan a cuál atribuirlo. Las alternativas eran (a) `organization_id` NULL solo para la categoría identity en `audit_events` y (b) la tabla global. (a) rompe el guardián de tablas tenant (`organization_id` ⇔ política `tenant_isolation`, y exigiría una política con `OR organization_id IS NULL` que con RLS en M4.03 dejaría **leer los eventos de identidad a todos los tenants**), la FK a `organizations` y la suite de aislamiento; (b) mantiene `audit_events` estricta (`organization_id NOT NULL`, FK, RLS) y no cuesta nada: ambas comparten el mismo trigger. Cuando existan memberships, un evento de seguridad que sí pertenezca a una organización (cambio de rol, invitación) se audita con `Audit.record`; `auth_audit_events` queda para lo que no tiene organización.
- **Append-only por trigger de PostgreSQL** (`reject_audit_mutation`, a nivel de **sentencia**: rechaza aunque el `UPDATE` no toque ninguna fila): `UPDATE`, `DELETE` y `TRUNCATE` fallan con `PG::RestrictViolation` ("… es append-only"), también por SQL crudo como `app_user` (criterio 1). `app_user` además no tiene `TRUNCATE` (privilegio ausente), y el trigger frena el `TRUNCATE` del propio dueño. Un `REVOKE` no habría bastado: `db/structure.sql` se vuelca sin privilegios, el trigger sí viaja. **Límite aceptado:** el dueño (`app_owner`) puede desactivar el trigger (`ALTER TABLE … DISABLE TRIGGER`): es un control contra la **aplicación**, no contra un DBA con privilegios. El modelo además es de solo lectura una vez guardado (`ActiveRecord::ReadOnlyRecord`).
- **Consecuencias operativas:** (1) el FK a `organizations` es `RESTRICT`: una organización con auditoría no se borra; el offboarding (P3) deberá definir un procedimiento privilegiado explícito. (2) Los specs con COMMIT real que auditan limpian con el dueño (`purge_organizations` desactiva el trigger solo dentro de su transacción); la suite normal usa fixtures transaccionales y no deja filas. (3) `db:truncate_all` y `db:seed:replant` fallan con la auditoría presente, a propósito.
- **Actor:** `Audit.record` lo toma de `actor:`, de `Current.principal` o del principal del contexto; sin ninguno es `system` (jobs, seeds, consola). **Contrato de los principales:** un principal declara su tipo con `actor_type` (`user`, `api_key`, `platform_staff`); sin él se deriva del nombre de su clase (`Identity::Principal::User` → `user`). `Access::Principal` (M0.08) debe exponer `actor_type`.
- **Request:** `request_id`, IP (`request.remote_ip`) y user agent salen de `Current` (los fija `Api::RequestMetadata`, incluido en `Api::BaseController`); los jobs no los tienen (NULL).
- **Privacidad del diff** (`Audit::Diff`): solo se guardan las claves de primer nivel que **cambiaron**; los sensibles se **enmascaran como `[FILTERED]`** (la clave se conserva: que cambió una contraseña es un hecho auditable; cuál era, no) con el MISMO criterio que los logs, `ActiveSupport::ParameterFilter` sobre `config.filter_parameters` (`passw`, `email`, `secret`, `token`, `_key`, `crypt`, `salt`, `certificate`, `otp`, `ssn`, `cvv`, `cvc`) más `digest`, `csrf` y `ciphertext`, y **recursivo**: un jsonb `settings: { whatsapp_token: … }` o un array de hashes también se enmascaran. El criterio es por subcadena del nombre, así que enmascara de más (`footprint` contiene `otp`) y nunca de menos; `email` está en la lista, de modo que un cambio de correo sale `[FILTERED]`. Los atributos que el sujeto declara con `encrypts` también salen `[FILTERED]` (se compara el valor real para saber si cambió, pero nunca se almacena). Probado con un modelo con Active Record Encryption real. Una creación pasa solo `after:`, un borrado solo `before:`.
- **Límite de la privacidad del diff:** el filtro es por NOMBRE; no sabe que un campo libre (`notes`, un jsonb) contiene un dato personal. **Regla:** la PII auditable debe ir **cifrada** (`encrypts`) o **auditarse por id** (el sujeto es el registro y el valor no se copia a `before`/`after`/`metadata`). Ver [13](13-privacy-ley-787.md#auditoría-y-datos-personales).
- **Login fallido (criterio 2):** `auth.login_failed` guarda IP, user agent, `request_id`, el `user_id` si la cuenta existe y un **seudónimo del correo normalizado** (`Audit.pseudonymize`: HMAC-SHA256 con clave derivada de `secret_key_base`, como el token CSRF; un SHA-256 simple permitiría confirmar por fuerza bruta qué correos intentaron entrar); nunca la contraseña ni el correo en claro (podría ser PII o una contraseña escrita en el campo equivocado). **Es un dato personal seudonimizado, no anónimo** (la IP y el user agent también lo son): ver la retención propuesta abajo. El evento se escribe fuera de transacción y sobrevive al `401`. La búsqueda de la cuenta se hace SIEMPRE (exista o no) para que ambos fallos hagan el mismo trabajo. `user_id` no lleva FK: la evidencia no debe depender de la vida de la cuenta (anonimización, Ley 787).
- **Falla cerrado:** la auditoría de identidad es parte del login. Un login **correcto** y su evento son atómicos (misma transacción: si falla el evento, no hay sesión) y un login **fallido** cuyo evento no se puede escribir responde `500`, no `401`: preferimos no autenticar ni rechazar en silencio sin dejar rastro. Costo: una indisponibilidad de la tabla de auditoría detiene el login; es el comportamiento buscado en una plataforma que exige trazabilidad.
- **Retención propuesta de `auth_audit_events` (PENDIENTE, dueño: M4.x con el aviso de privacidad y el rate limiting M0.13/M4.04):** IP y user agent son datos personales. Propuesta: conservar 12 meses (ventana útil de investigación de incidentes) y luego borrar o anonimizar (IP truncada, sin user agent), con un procedimiento privilegiado del dueño de la tabla porque el trigger impide el `DELETE` desde la aplicación; particionar por mes (`created_at`) lo haría un `DROP PARTITION`. Sin decidir hasta tener la política de retención de la Ley 787 ([13](13-privacy-ley-787.md)).
- **Conectado:** login correcto o fallido, logout y revocación de todas las sesiones (identity), y `organization.provisioned` (`Audit::ProvisioningHook`, vía `ProvisionOrganization.after_provision`, clave `:audit_organization_provisioned`, desde `config.to_prepare`).
- **Memberships (conectado en M0.11 tras M0.08):** `Access::GrantRole` (único camino que escribe memberships: seeds, `OwnerHook` de la provisión, invitaciones de M4.01b) registra `membership.granted` (sujeto: el membership; `after`: `user_id`, `role`, `scope_level`, `company_id`, `branch_id`) en la MISMA transacción; si la auditoría falla, la concesión se revierte, y repetir una concesión (idempotente) no genera otro evento. El campo se llama `role` y no `role_key` porque el filtro del diff enmascara todo nombre con `_key`. **Desde M4.01b** el panel cambia, revoca y transfiere (`Access::Team`), y cada cambio audita `membership.changed` o `membership.revoked` (o la transferencia) en su transacción. Pendiente de M0.09: `module.enabled/disabled` (tarea explícita en el hito).
- **Auditoría y GET:** los GET corren en una transacción de SOLO LECTURA (`Access::RouteContextResolver`): un `Audit.record` o un `idempotent` dentro de un GET falla (500) en vez de escribir; nada audita lecturas. Los eventos de identidad (login, logout) no pasan por ahí. `idempotent` se declara después del `around_action` del contexto de `Access::Authorization` (hereda de `Api::BaseController`) y las acciones públicas abren su propio contexto antes.
- **Crecimiento:** una fila por acción y por evento de identidad, sin purga ni retención (no se pide). Índices `(organization_id, auditable_type, auditable_id)` y `(organization_id, created_at)`; `auth_audit_events` por `(user_id, created_at)` y `created_at`. Cuando la tabla afecte al rendimiento: particionar por mes (`created_at`) — el trigger y la FK deberán recrearse por partición (ADR-0022).

### Modo soporte (M4.01a2)

- **Acceso:** cookie `ceiba_support_session` (solo en el host del panel) **y** cabecera `X-Ceiba-Support-Grant` del mismo
  grant. Se corta al vencer el grant, al revocarlo, al desactivar al operador y al suspender la organización. Cerrar la
  sesión del back-office corta **todos** los accesos de soporte del operador, también los de otras pestañas. El traspaso es un código de un solo uso y de vida corta; solo se guardan digests.
- **Límite por IP:** el 404 de una sesión de back-office vencida no cuenta para el bloqueo por rutas inexistentes.
- **Retención (12 meses), manual, la ejecuta el dueño de las tablas (`app_owner`), no se automatiza:** en este orden,
  `platform_support_sessions` de los grants vencidos hace más de 12 meses, esos `platform_access_grants` y los eventos
  `support.*` de `platform_audit_events` de la misma antigüedad (solo esos). El trigger append-only rechaza el `DELETE`, así
  que el dueño lo desactiva para ese paso y lo vuelve a activar en la misma transacción.

## API keys

```
api_keys
  id, organization_id, name, token_digest (SHA-256), prefix (16 visibles: marca y 8 caracteres), scopes text[],
  last_used_at, expires_at NULL, revoked_at NULL, created_by_user_id, timestamps
```

- Formato `cb_live_<32 alfanuméricos>`; `cb_test_` donde `API_KEY_ENVIRONMENT=test` (staging). El token en claro se muestra
  **una sola vez**, con `Cache-Control: no-store`, y emitirlo no usa `Idempotency-Key`.
- Se busca por la huella: es la única consulta sin filtro de organización ([03](03-multi-tenancy.md#caminos-privilegiados)).
- Máximo 2 claves activas por organización. No vencen solas: se revocan (efecto inmediato) o se rotan, y la anterior sigue
  7 días.
- Scopes `read:appointments` y `write:appointments`, traducidos a permisos por el manifiesto del módulo
  ([05](05-module-system.md)); no hay escritura sin lectura.
- El principal `ApiKey` tiene alcance de **organización**. Las empresas a las que accede se limitan a las que tienen el módulo
  activo. La clave es de la organización y **sobrevive** a que se quite o degrade a quien la creó: se revoca a mano.
- Crear, listar, rotar y revocar exigen `platform.api_key.manage` (`org_owner` y `org_admin`) y una sesión completa; crear y
  rotar, además, la verificación en dos pasos activa. El soporte no ve las claves. Límite conocido: activar el segundo factor no
  cierra las sesiones abiertas antes.
- **Rutas abiertas, solo por declaración (`accepts_api_key!`):** listar y crear citas; confirmar, registrar llegada, completar,
  marcar ausencia, cancelar y reprogramar; listar y ver servicios. Cualquier otra responde `403 api_key.not_allowed`; la
  plataforma y los tableros de operador, el `404` uniforme. Una clave inválida, revocada o vencida es `401`.
- **Sin datos de clientes:** las citas salen sin `customer_id`, `customer_name` ni `notes`, y crear con `notes` es `400`.
- El token no llega a logs, Sentry (backend y panel), auditoría ni caché del navegador.
- **Antes de los 120 por clave actúan los límites de la capa 1:** el general por IP (600 / 5 min, unas 120 por minuto) lo
  comparten las claves que salen de una misma dirección, y una petición sin `User-Agent` recibe `403 request.blocked`: la
  integración debe enviar uno.
- **Una clave no debe enviar `Origin` ni `Referer` ajenos:** la comprobación de origen sigue activa y sus escrituras
  responderían `403 auth.origin_forbidden`. Una integración de servidor a servidor no los envía.

## Enlaces de invitación (M4.01b)

El token de una invitación es un secreto de acceso: solo se guarda su digest, rota al reenviar y muere al usarse. No
aparece en logs, errores de Sentry ni en el `Referer`. Un token inventado y una organización inventada responden el mismo
`404`, y no se toma ningún candado antes de encontrar el digest.

## Enlaces firmados (cliente final)

- Token aleatorio de 32 bytes (43 caracteres urlsafe), guardado como digest SHA-256 en `public_tokens`, con `purpose`
  (`manage_appointment`), `appointment_id`, `origin` y `expires_at`. Ruta: `/api/public/v1/c/:slug/manage/:token`
  (página: `/c/:slug/manage/:token`); un token de otra empresa, un slug que no es el suyo o un token que no existe
  responden el mismo 404 `public_link.invalid`.
- **Origen:** `message` (el de la confirmación y cada recordatorio) o `booking` (el que devuelve la respuesta de la reserva
  para «Ver o cambiar mi cita»). Ambos ven, cambian y cancelan; solo `message` ve el teléfono enmascarado
  («+505 •••• 2210») y gestiona los recordatorios, porque solo ese enlace llegó al número del cliente.
- **Vencimiento:** `expires_at = starts_at + 24 h`, sin tope de 7 días: un recordatorio de una cita lejana tiene que
  funcionar. La validez se comprueba al leerlo, no con un barrido.
- **Uso efectivo único:** cancelar o reprogramar lo consume (`used_at`); reprogramar emite uno nuevo para la cita nueva (con
  el mismo origen) y la confirmación de la cita nueva lleva otro. Cambiar los recordatorios no lo consume.
- **Revocación:** solo cuando la cita deja de estar próxima por cualquier vía (cancelada, reprogramada, check-in,
  completada, no show): se revocan todos sus enlaces vivos. Confirmarla no revoca.
- Viaja en la URL (trade-off aceptado y documentado): por eso es de alcance mínimo, caduca y **no se registra**: el token se
  redacta (`/manage/[FILTERED]`) en los logs JSON, en el `instance` del problem+json y en los eventos de Sentry
  (`Observability::SensitivePath`), además de `filter_parameters`.
- Principal `Access::Principal::PublicToken(id, appointment_id)`: no tiene ningún permiso; el alcance de idempotencia es
  `public_token:<id>`. Los clientes restaurados no reciben enlaces para citas reservadas antes de `restored_at`.
- **Excepción aceptada: el token en claro dentro de dos registros cifrados.** La respuesta `201` de la reserva y la de
  reprogramar llevan `manage_token`, y la idempotencia guarda la respuesta entera (`idempotency_keys.response_body`, cifrada,
  vence a las 24 h) porque un reintento con la misma clave debe devolver **el mismo** token; el payload de una entrega
  pendiente (`notifications_deliveries`, cifrado) lleva la URL del mensaje. Leerlos exige la base y la clave de cifrado; fuera
  de esos dos campos el token solo existe como digest.

## Rate limiting en dos capas

**Capa 1: Rack::Attack** (middleware, **antes** de autenticar y sin tocar la BD). Store en Redis, namespace `ratelimit:`. Solo usa claves disponibles sin sesión:

| # | Regla | Clave | Límite / ventana |
| --- | --- | --- | --- |
| 1 | Catch-all | IP | 600 / 5 min |
| 2 | `POST /api/v1/auth/login` | IP | 30 / 15 min (un equipo entero comparte IP; la fuerza bruta la frenan la regla 3 y el bloqueo por cuenta) |
| 3 | `POST /api/v1/auth/login` | email normalizado (del body) | 10 / 15 min |
| 4 | Reset de contraseña (pedir y confirmar) | IP; por cuenta, al enviar | 10 / 1 h por IP. Por cuenta, 3 correos por hora: las demás peticiones reciben la misma respuesta y no envían |
| 5 | Disponibilidad pública | IP + slug | 60 / 1 min |
| 6 | Crear reserva pública | IP + slug | 5 / 10 min |
| 12 | Invitaciones anónimas (`/api/v1/invitations/…`) | IP | 120 / 15 min (`RATE_LIMIT_INVITATION_IP`) |
| 11 | Cambios y disponibilidad desde un enlace firmado (cancelar, reprogramar, recordatorios, horas libres) | IP + slug | 10 / 10 min |
| 7 | Webhook de WhatsApp | IP de origen | 600 / 1 min (HMAC verificado en el controlador). Fuera del catch-all y del bloqueo por 404 (Meta envía ráfagas desde pocas IPs); `RATE_LIMIT_WHATSAPP_WEBHOOK` (M3.03) |
| 8 | 404/405 repetidos | IP | 10 / 5 min → bloqueo de 1 h |
| 9 | User agent vacío o en la lista de bloqueo | — | bloquear |
| 10 | Archivos de marca (`GET /api/storage/…`) | IP | 300 / 1 min |

**Capa 2: `rate_limit` de Rails 8** (en controladores, **después** de autenticar), con el principal ya resuelto:

| Familia | Clave | Límite / ventana |
| --- | --- | --- |
| API del panel | `user_id` (el operador, en soporte) | 2000 / 5 min (`RATE_LIMIT_PRINCIPAL`) |
| Códigos TOTP y contraseña para activar el 2FA | `user_id` (IP sin sesión) | 10 / 15 min (`RATE_LIMIT_USER_TOTP`) |
| Invitar y reenviar, un solo contador | `user_id` | 20 / 1 h (`RATE_LIMIT_INVITE_USER`) |
| Reportes (resumen de citas y, en el back-office, métricas de los pilotos por operador), un solo contador | `user_id` | 30 / 1 min (`RATE_LIMIT_REPORTS`) |
| API de integradores | `api_key_id` | 120 / 1 min |
| Reportes vía API | `api_key_id` | 10 / 1 min |

> **Corrección respecto a `plans/`:** la tabla original ponía límites por `user_id` en Rack::Attack, "primero en la cadena". En ese punto no hay sesión resuelta y resolverla obligaría a consultar la BD en el middleware. Por eso se divide en dos capas.

- Todos los `429` llevan `Retry-After`, `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` y un cuerpo problem+json.
- Los límites se configuran por ENV (sin redeploy); dev y test holgados.

**Implementación de la capa 1 (M0.13)** — `config/initializers/throttling.rb` y `config/middleware/rate_limiting.rb`; `rack-attack 6.8.0` + `redis 6.0.0` (la gema `redis` la necesita `ActiveSupport::Cache::RedisCacheStore`; Sidekiq usa `redis-client`).

| Regla implementada | Variable de entorno (límite) | `code` del 429 |
| --- | --- | --- |
| 1 catch-all por IP, 600 / 5 min (las sondas `/api/health` y `/api/ready` no cuentan) | `RATE_LIMIT_CATCH_ALL` | `rate_limit.exceeded` |
| 2 login por IP, 30 / 15 min | `RATE_LIMIT_LOGIN_IP` | `rate_limit.exceeded` |
| 3 login por correo normalizado, 10 / 15 min | `RATE_LIMIT_LOGIN_EMAIL` | `rate_limit.exceeded` |
| 4 pedir y confirmar el restablecimiento, por IP, 10 / 1 h, con el tope de 4 KB del login | `RATE_LIMIT_PASSWORD_RESET_IP` | `rate_limit.exceeded` |
| 9 agente de usuario vacío o de un escáner conocido (las sondas y el webhook de WhatsApp quedan exentos; `curl` no está en la lista) | — | `request.blocked` (403) |
| Operador: login por IP 5 y por correo 10; segundo factor por IP 10; cada 15 min (M4.01a1, contadores propios) | `RATE_LIMIT_PLATFORM_LOGIN_IP`, `RATE_LIMIT_PLATFORM_LOGIN_EMAIL`, `RATE_LIMIT_PLATFORM_MFA_IP` | `rate_limit.exceeded` |
| Operador: segundo factor por **id de staff**, 10 / 15 min (capa 2, `rate_limit` de Rails en el controlador, porque el cuerpo no lleva el correo; `mfa` y la confirmación comparten contador; falla abierto como la capa 1) | `RATE_LIMIT_PLATFORM_MFA_STAFF` | `rate_limit.exceeded` |
| 12 invitaciones anónimas por IP, 120 / 15 min | `RATE_LIMIT_INVITATION_IP` | `rate_limit.exceeded` |
| Contraseña y códigos TOTP de usuarios por `user_id`, 10 / 15 min (capa 2, M4.01b) | `RATE_LIMIT_USER_TOTP` | `rate_limit.exceeded` |
| 5 página de reserva (`GET /c/:slug`, M3.02) y disponibilidad pública por IP + slug, un mismo contador, 60 / 1 min (M1.04; la ruta se compara decodificada, sin distinguir mayúsculas y con o sin barra final, para que una variante no abra otro contador) | `RATE_LIMIT_PUBLIC_AVAILABILITY` | `rate_limit.exceeded` |
| 6 crear una reserva pública (`POST /c/:slug/appointments`) por IP + slug, 5 / 10 min (M3.02). Cuenta todo `POST`, también los 422 y las repeticiones con la misma clave: la página valida antes de enviar | `RATE_LIMIT_PUBLIC_BOOKING` | `rate_limit.exceeded` |
| 11 cambios desde un enlace firmado (`POST`/`PUT`/`DELETE` de `cancellation`, `reschedule` y `reminders/:channel` bajo `/c/:slug/manage/:token`) y su disponibilidad (`GET .../availability`, que corre el motor entero: quien reserva una vez no gana búsquedas extra) por IP + slug, un mismo contador, 10 / 10 min (M3.04). Ver la cita no cuenta | `RATE_LIMIT_PUBLIC_MANAGE` | `rate_limit.exceeded` |
| 10 archivos de marca (`/api/storage`) por IP, 300 / 1 min (M2.04) | `RATE_LIMIT_STORAGE` | `rate_limit.exceeded` |
| 8 cuenta por IP las respuestas de **ruta inexistente** (404/405): a las 10 en 5 min, bloqueo de 1 h | `RATE_LIMIT_NOT_FOUND` | `rate_limit.blocked` |

Los límites de reportes llegan con los módulos que los usan; el de la API de integradores es `RATE_LIMIT_API_KEY`, con contador propio por clave. Los 404 de `/sidekiq` y `/flipper` en el host del back-office no cuentan para la regla 8: un tablero abierto con la sesión vencida los sondea.

- **Store:** Redis, `RedisCacheStore` con namespace `ratelimit` (claves `ratelimit:rack::attack:...`). En test la URL ya fuerza la base 15 (`config/initializers/redis.rb`). **Falla abierto:** si Redis no responde el límite no se aplica (se registra `rate_limit.store_error`); preferimos dejar pasar a cerrar el login.
- **Posición:** justo después de `ActionDispatch::RemoteIp` (la clave es `request.env["action_dispatch.remote_ip"]`, la IP del cliente tras los proxies de confianza, no `Rack::Request#ip`) y de `RequestId` (el 429 lleva el `request_id`).
- **El correo nunca se guarda en Redis:** la clave de la regla 3 es el SHA-256 del correo normalizado (`strip.downcase`, igual que `Identity::User`). Solo se lee el cuerpo si es JSON de hasta 4 KB; un cuerpo ilegible no rompe la regla (lo rechaza la API como siempre).
- **Cierres de bypass (revisión de M0.13):** las rutas de la API no admiten extensión de formato (`format: false`; `/login.json` esquivaba las reglas 2 y 3, y además la regla casa `/login` con o sin extensión); el cuerpo del login se lee tras `lstrip` y uno de más de 4 KB (o con `Transfer-Encoding`) se rechaza con **413** `request.too_large` en vez de saltarse la regla 3 con relleno; la clave por IP agrupa **IPv6 por /64**; si resolver la IP lanza `IpSpoofAttackError` se usa la dirección del par.
- **Cabeceras del 429:** `Retry-After` y `RateLimit-Reset` = segundos hasta el fin de la ventana (para el bloqueo de la regla 8, hasta el fin del bloqueo); `RateLimit-Limit` = el límite; `RateLimit-Remaining: 0`. Las ventanas son fijas, alineadas con el epoch.
- **Regla 8:** cuenta SOLO las respuestas de ruta inexistente (`ActionController::RoutingError`, método HTTP desconocido), que `RateLimiting::NotFoundTracker` reconoce por `action_dispatch.exception`. **No** cuenta los 404 de negocio (recurso no visible, contexto inconsistente de `Access::RouteContextResolver`): los provoca un usuario legítimo y una clínica entera comparte IP. Spec: 12 `resource.not_found` seguidos no bloquean. Excepción: fuera de `auth/*`, el 404 de la API de plataforma a quien no es staff sale por el mismo camino que una ruta inexistente (mismas cabeceras) y **sí** cuenta, para que no se distingan.
- **Desarrollo y test:** en desarrollo los límites por defecto son holgados (`RateLimiting::DEVELOPMENT_LIMITS`; las variables los sustituyen); en test Rack::Attack está **desactivado** (`Rack::Attack.enabled = false`) y `spec/requests/rate_limiting_spec.rb` lo activa con el reloj congelado y el store reiniciado.
- **Proxies de confianza:** configurar `trusted_proxies` para que `remote_ip` sea la IP real tras kamal-proxy, y **verificarlo en los logs** (criterio de aceptación de M0.13).
- **Gotcha NAT:** una clínica con 10 recepcionistas comparte una IP. Por eso nada autenticado se limita solo por IP, más allá del catch-all holgado.
- No se resuelve con rate limiting: cuotas de producto (mensajes por plan), dobles reservas (constraint de BD), límites comerciales por organización.

## Transporte y cabeceras

- Solo HTTPS; HSTS con `preload`.
- **Sin CORS**: cada superficie es su propio origen y llama a su propio `/api` (`app.<dominio>` y `admin.<dominio>`, [ADR-0050](../adr/0050-back-office-como-app-aparte-en-su-propio-subdominio.md)). Si algún día existen integradores desde navegador, se agrega una lista explícita de orígenes, nunca `*`.
- **Superficie del operador (M4.01a1):** `/api/v1/platform/*` existe solo en el host de `BACKOFFICE_ORIGIN` (se lee `Host`, no `X-Forwarded-Host`) y solo acepta ese `Origin`, y el resto de la API solo `APP_ORIGINS`: `app.` y `admin.` son el mismo *site*, así que `SameSite` no los separa. Fuera de `auth/*` cualquier fallo (host, origen, sesión, CSRF) es el mismo 404 que una ruta inexistente. `/sidekiq` y `/flipper` conservan la CSP de cada herramienta y añaden `frame-ancestors 'none'`. El operador de desarrollo (`operador@plataforma.ceiba.test`, contraseña `ceiba-demo-2026`, secreto TOTP `CEIBADEMOSTAFFTOTP234567CEIBADEM`) no se crea en `RAILS_ENV=production`. Cada cambio hecho en Flipper UI queda en `platform_audit_events` (`flipper.changed`, M4.01a2).
- En todas las respuestas (M0.13, middleware `SecurityHeaders`, el primero de la pila, así que también cubre los 4xx que responden otros middlewares: `ApiRequestGuard`, Rack::Attack, `HostAuthorization`): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'` y `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`. **HSTS** (`max-age=63072000; includeSubDomains; preload`) **solo en producción** (`Rails.env.production?`), pisando el valor que emite `force_ssl`. La CSP de la API es solo `frame-ancestors` porque una CSP más estricta rompería Swagger UI (scripts en línea en desarrollo, test y staging).
- **CSP:** estricta en booking (`default-src 'self'`, imágenes del bucket propio, sin `unsafe-inline`); en el panel, CSP con nonces o hashes. **Panel (M4.02):** el proxy la envía **bloqueante** (`script-src 'self'` más el hash del preámbulo de Vite; `style-src` con `unsafe-inline`, que los componentes de Radix necesitan; `img-src` con `data:` y `blob:`). Todo E2E falla ante una violación y el smoke `m4.02-csp.spec.ts` la prueba contra el build de producción. El back-office sigue en modo reporte. Booking (M3.02): `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`, sin `unsafe-inline` (por eso las hojas inferiores usan `<dialog>` nativo: los diálogos de Radix inyectan `<style>` en tiempo de ejecución, y la página arranca su única petición con `prefetch.js`, un archivo propio y no un script en línea). En desarrollo el proxy la envía en modo reporte con `connect-src` abierto a `ws:`/`wss:`, porque el servidor de Vite mete un script en línea y un websocket; aplicada de verdad se prueba contra el build de producción en el smoke `m3.02-reserva.spec.ts`, que falla ante cualquier `securitypolicyviolation`. La cabecera en producción la pone el front que sirva el build (M4.04).
- Uploads (branding): PNG, JPG y WebP; **sin SVG** en el MVP; validación del tipo real (magic bytes) y límites de tamaño.

## Webhooks de WhatsApp

Implementado en M3.03 (`Notifications::Webhooks::WhatsappController`, `/api/webhooks/whatsapp`; [ADR-0046](../adr/0046-recordatorios-por-escaner-y-whatsapp-enrutado-por-huella.md)).

- Se verifica `X-Hub-Signature-256` (HMAC-SHA256 con `WHATSAPP_APP_SECRET`) sobre el body crudo (`request.raw_post`), antes de parsear.
- Comparación en tiempo constante (`ActiveSupport::SecurityUtils.secure_compare`); un fallo de firma da `401` problem+json
  (`notifications.webhook_signature_invalid`) y queda en el log con el `request_id`, nunca con el cuerpo.
- La verificación de la suscripción (`GET`) compara `hub.verify_token` con `WHATSAPP_VERIFY_TOKEN` en tiempo constante; si
  no coincide, `403`.
- Los dos secretos son obligatorios en producción (`KeyError` con el nombre de la variable); fuera de producción hay valores
  de desarrollo fijos y públicos, nunca uno real.
- Procesamiento asíncrono: el controlador solo guarda el evento entrante (contenido cifrado) y responde `200`; un job lo
  procesa de forma idempotente por su clave (`<id>` del mensaje, o `<id>:<estado>`: Meta repite el id en cada estado).
- Anónimo por diseño: está en las allowlists de autenticación y autorización con su motivo.
- El cuerpo trae el teléfono, el nombre de perfil y el texto del cliente: `wa_id`, `recipient_id`, `profile`, `from`,
  `body` y `text` están en `filter_parameters`.

## JWT: receta si llega la app móvil

Access token de 15 min con algoritmo asimétrico (EdDSA o RS256) y `kid` para rotar; claims `iss`, `aud`, `exp`, `nbf`, `jti`, `sub`; sin PII. Refresh rotativo guardado como digest, con **detección de reuso**: si se reusa, se invalida toda la familia. Denylist por `jti` para el logout. Algoritmos fijados explícitamente; se rechazan `alg: none` y cualquier algoritmo desconocido.

## Dependencias y secretos

- `brakeman`, `bundler-audit` y `pnpm audit` en CI; Dependabot mensual.
- CI exige motivo y fecha de revisión a cada aviso de la configuración efectiva de `pnpm audit`, y la fecha vencida lo rompe; los hooks de pnpm quedan fuera de este control ([ADR-0040](../adr/0040-excepciones-de-pnpm-audit-con-fecha-de-revision.md)).
- Secretos en Rails credentials y Kamal secrets; runbook de rotación ([10](10-infrastructure.md)).

## Checklist bloqueante para el primer piloto

- [x] Deny by default con allowlist explícita: autenticación (M0.07, spec que recorre todas las rutas) y autorización (M0.08: `verify_authorized`/`verify_policy_scoped` globales; `skip_authorization!` con motivo y allowlist)
- [x] Sesiones en BD revocables y cookies con sus flags (M0.07)
- [x] CSRF funcional en el panel: token + Origin en el backend (M0.07) y envío automático desde el cliente (M0.12)
- [ ] `Idempotency-Key` en la creación de citas y en el envío de recordatorios (M0.11, M1.05, M3.03). Recordatorios (M3.03 ✅): clave por despacho `appointment:<id>:reminder:<tipo>`, única por empresa en `reminder_dispatches` y en `deliveries`
- [ ] Rack::Attack y `rate_limit` con la IP real verificada: Rack::Attack con la IP real tras el proxy de desarrollo (M0.13 ✅); `rate_limit` por usuario (M4.02 ✅); repetir tras el proxy de producción (M4.04)
- [x] 2FA obligatorio para `PlatformStaff` (M4.01a1), y para `org_owner` y `org_admin` (activación del dueño en M4.01b, exigido en el login en M4.02)
- [x] Principal `User` pasando por Pundit (M0.08); `ApiKey` con sus scopes (M4.02b) y `PublicToken` como interfaz que niega todo (M3.04)
- [x] Matriz de autorización en specs (M0.08, `bin/ci backend-test`), con la allowlist de `skip_authorization!` verificada contra las rutas reales y los cops `Ceiba/AccessPolicyRoles` y `Ceiba/AuthorizationSkips`
- [ ] Suite de aislamiento de tenant (M0.05) y **RLS activo** (M4.03)
- [ ] `brakeman` + `bundler-audit` en CI (M0.02)
- [ ] Aviso de privacidad y consentimientos según la Ley 787 (M3.01, M4.05)
