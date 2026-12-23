# ADR-0049: Back-office de plataforma dentro del panel, soporte de solo lectura sin bypass de RLS, invitaciones y un solo dueño

| Campo | Valor |
| --- | --- |
| Estado | aceptada, **enmendada por [ADR-0050](0050-back-office-como-app-aparte-en-su-propio-subdominio.md)** el 2026-12-23: el back-office es una app aparte en `admin.<dominio>` y el soporte entra al panel con un código de un solo uso (cambian las decisiones 1, 2, 4, 7, 9 y 17) (enmienda [04-access-control §Operador de plataforma](../architecture/04-access-control.md#operador-de-plataforma) y la fila «Back-office» de [03 §Caminos privilegiados](../architecture/03-multi-tenancy.md#caminos-privilegiados): el grant ya no usa un rol con bypass de RLS) |
| Fecha | 2026-12-21 |
| Origen | Exploración y propuesta de M4.01 (SDD) y revisión de diseños en el lienzo ([página «Back-office, invitaciones y usuarios (M4.01)»](https://claude.ai/artifact/WtdEAxnNRBqKiYPFLY2P4N#page-plataforma5)); el desarrollador resolvió las decisiones y aprobó los diseños el 2026-12-21 |

## Contexto

- **No hay operador de plataforma.** Una organización se da de alta solo desde la consola con
  `Tenancy::ProvisionOrganization`, y el dueño se crea con contraseña (`Identity::ProvisionUser`, "no es invitación"). No
  existen invitaciones, ni gestión de usuarios y roles, ni 2FA (no hay `rotp` en el `Gemfile`).
- **Las piezas del panel no sirven tal cual para el staff:** `sessions.user_id` es FK a `users`; `audit_events` exige
  `organization_id`; `Api::BaseController` incluye `Access::Authorization`, que solo envuelve a `Identity::Principal::User`;
  `Access::RouteContextResolver` exige un membership.
- **La plataforma es encargada del tratamiento** (Ley 787): el staff no debe leer datos de los clientes de un negocio sin un
  motivo, por tiempo limitado y con registro.
- **RLS existe pero no está activo** (M4.03). La arquitectura decía que el back-office usaría un rol con `BYPASSRLS` dentro del
  grant (04-access-control, 03-multi-tenancy, 09-data-conventions).
- **`Tenancy.with_context(read_only: true)`** ya abre una transacción `READ ONLY` en la BD. Un `Audit.record` dentro de un GET de
  solo lectura falla a propósito (11-security §Auditoría y GET).
- **Suspender ya tiene efectos en el código:** `RouteContextResolver` responde `403 access.organization_suspended` y
  `Tenancy::PublicDirectory` trata una organización suspendida como puerta cerrada (404). Pero `ReminderScanJob` recorre solo
  `Tenancy::Directory.active_organization_ids`: hoy, suspender detiene los recordatorios.
- **Un solo `org_owner` no está garantizado por la BD:** `memberships` tiene un UNIQUE por (organización, usuario, rol,
  empresa, sucursal), y el `role_id` de `org_owner` es un UUID distinto por entorno (lo sincroniza `CatalogSync`), así que un
  índice parcial por rol no se puede escribir.

## Decisión

> Las decisiones 1, 2, 4, 7, 9 y 17 se leen con los cambios de [ADR-0050](0050-back-office-como-app-aparte-en-su-propio-subdominio.md). El texto original se conserva como
> historial; donde difieran, manda ADR-0050.

1. **El back-office vive en el panel** (`apps/panel`), bajo `/platform/*`, con rutas lazy y un shell propio. Su código va en
   `frontend/apps/panel/src/backoffice/`: `src/platform/` ya es el núcleo del panel (auth, branding, clientes). No es una app
   separada. En el backend, un pack nuevo `packs/platform/backoffice` (namespace `Backoffice`) con controllers
   `Api::Platform::*` bajo `/api/v1/platform/*`.
2. **El operador es un `PlatformStaff`, no un usuario:**
   - tabla global `platform_staff` (correo `citext` único, nombre, `password_digest`, secreto TOTP cifrado con Active Record
     Encryption, `totp_enabled_at`, `totp_last_step`, `active`);
   - login aparte en `/platform/login`, con su tabla `platform_sessions` y su cookie `ceiba_platform_session`
     (`__Host-ceiba_platform_session` en producción y staging), con los mismos atributos que la del panel;
   - CSRF propio: HMAC del id de la sesión de staff, con un propósito distinto del panel;
   - las dos cookies pueden coexistir en el mismo navegador; el cliente TS guarda un token CSRF por sesión.
3. **2FA obligatorio para el staff desde M4.01a1** (opción B):
   - TOTP con `rotp` (ventana de ±1 paso y anti-repetición por paso usado), QR generado en el servidor con `rqrcode` (el
     secreto nunca llega como dato a JavaScript, solo el SVG y la clave para escribirla a mano) y 8 códigos de respaldo de un uso
     (10 caracteres, guardados como digest);
   - login en dos pasos: la contraseña crea una sesión **pendiente de verificación** (10 min, solo sirve para verificar o
     activar el TOTP); el TOTP o un código de respaldo la **rota** a una sesión completa. Sesión completa de staff:
     inactividad 30 min y absoluta 12 h;
   - el primer login obliga a activar el TOTP;
   - las primitivas (`Identity::Totp`, `Identity::BackupCodes`) no saben de quién es el secreto: M4.01b las usa para el dueño y
     M4.02 para forzarlo a `org_owner` y `org_admin`.
4. **`/api/v1/platform/*` responde `404` a quien no es staff**, con o sin sesión del panel, con sesión de staff pendiente o
   vencida: el mismo cuerpo que una ruta inexistente. Solo `/api/v1/platform/auth/*` (login, verificar y activar el TOTP,
   logout) responde a un anónimo. El SPA es público, así que el 404 del front es cosmético: la barrera es el backend.
5. **Dos principales nuevos en `access`:**
   - `Access::Principal::PlatformStaff` (`kind :platform_staff`): las acciones de plataforma sin grant. No pasa por la matriz de
     roles; lo autoriza `Api::Platform::BaseController`.
   - `Access::Principal::StaffSupport`: el modo soporte. Implementa el mismo contrato que `Access::Principal::User` (`can?`,
     `reach`, `member?`, `sees_company?`, `sees_branch?`, `permission_keys_in`, `company_permission_keys_in`, `module_active?`,
     `organization_ids`, `activate!`), más `masks_pii?` (verdadero; falso en los demás). Sus permisos son sintéticos: todas
     las claves registradas cuya acción es `read` (no `read_own`), en alcance de organización, solo en la organización del grant.
   - Ambos declaran `actor_type = "platform_staff"`. Una spec de contrato compartida corre contra `User` y `StaffSupport`.
6. **Sin grant, el staff puede:** listar organizaciones, provisionar, activar o desactivar módulos por empresa, suspender y
   reactivar, reenviar o revocar la invitación del dueño, y usar Sidekiq Web y Flipper UI. Escribe datos de un tenant, pero no
   lee PII de sus clientes.
   - **El listado es un camino privilegiado explícito:** muestra, por organización, conteos de empresas y sucursales, enlaces,
     dueño y estado de su invitación. Son tablas tenant leídas a través de organizaciones.
   - Lo hace un solo lector, `Backoffice::OrganizationDirectory`, añadido archivo por archivo a `AllowedFiles` de
     `Ceiba/TenantBypass`, como `Tenancy::PublicDirectory`.
   - Con RLS activo necesitará una función `SECURITY DEFINER` o el rol privilegiado (M4.03). «Sin bypass» aplica al grant, no
     a este listado.
7. **El soporte es just-in-time, de solo lectura y SIN bypass de RLS** (enmienda):
   - `platform_access_grants(staff_id, organization_id, reason, expires_at, revoked_at)`: motivo de 20 caracteres o más,
     duración 30 min, 1 h o 4 h, se conserva 12 meses;
   - el panel envía `X-Ceiba-Support-Grant: <grant_id>` y la cookie de staff; `Api::Authentication` arma el `StaffSupport`;
   - el contexto se abre SIEMPRE con `Tenancy.with_context(organization:, read_only: true)` como `app_user`: con RLS activo, la
     propia política `tenant_isolation` aísla la organización del grant;
   - toda petición que no sea `GET`/`HEAD` responde `403 platform.support_read_only`, y la transacción `READ ONLY` de la BD es
     la segunda barrera;
   - un grant vencido o revocado responde `403 platform.support_grant_expired`.
8. **Auditoría de plataforma en una tabla global nueva**, `platform_audit_events`:
   - es append-only con el mismo trigger que `audit_events`;
   - registra login, verificación y logout del staff, grant creado o revocado, cada lectura en soporte (`support.viewed`, con la
     plantilla de la ruta) y cada PII revelada (`support.pii_revealed`, con los nombres de los campos, nunca los valores);
   - las lecturas y lo revelado se escriben en su **propia transacción**, antes de abrir el contexto de solo lectura (como
     `auth.login_failed`); si no se puede escribir, la petición responde `500` (falla cerrado);
   - lo que el staff escribe en una organización (alta, módulos, suspensión, invitación del dueño) va a `audit_events` de esa
     organización con `actor_type = platform_staff`.
9. **PII enmascarada en soporte:** el teléfono y el correo de los clientes salen enmascarados cuando `principal.masks_pii?`.
   «Mostrar» es un `POST` del API de plataforma, nunca una ruta del panel: audita primero y luego lee en el contexto de solo
   lectura.
10. **`platform_access_grants` y `platform_audit_events` son globales aunque tienen `organization_id`:** van, con su motivo
    escrito, a las exenciones del guardián de tablas tenant (`tenant_tables_consistency_spec`) y a `GLOBAL_TABLES` de la suite
    de aislamiento, como `whatsapp_message_routes`. El grant se resuelve antes de que exista un contexto.
11. **Suspender** exige un motivo y no borra nada:
    - bloquea el panel de la organización (ya lo hace `RouteContextResolver`) y la reserva pública (ya lo hace
      `PublicDirectory`);
    - los recordatorios de las citas ya reservadas **se siguen enviando**: `ReminderScanJob` recorre las organizaciones activas
      y las suspendidas;
    - reactivar devuelve todo como estaba;
    - el texto del diálogo sigue esta decisión, no el artboard, que decía «los recordatorios se detienen».
12. **Invitaciones** (M4.01b):
    - tabla tenant `invitations` (RLS): correo normalizado con NFKC, rol, empresa y sucursal de destino, quién invita,
      `token_digest`, `expires_at` (7 días), `accepted_at` y `revoked_at`;
    - el token es `<organization_id>.<aleatorio de 256 bits>`: la aceptación anónima abre el contexto de la organización
      antes de buscar el digest;
    - reenviar rota el token (el anterior deja de servir) y renueva el vencimiento. Hay una sola invitación pendiente por
      organización y correo;
    - la página de una invitación vencida solo dice «Pida a quien lo invitó que le reenvíe la invitación»: **no hay endpoint
      público para pedir el reenvío**;
    - un correo con cuenta inicia sesión y acepta sin crear otra contraseña;
    - el correo lo envía un mailer propio (`Access::InvitationMailer`), no `Notifications::Deliver`, que es para clientes
      finales con consentimiento;
    - quién invita a qué rol sigue la fila «Usuarios: invitar» de la matriz de 04-access-control. Cambiar un rol y quitar un
      acceso siguen la misma regla. El modal solo lista los roles que quien invita puede dar, y nunca «Dueño».
13. **La organización nace sin dueño hasta que se acepta la invitación:**
    - `Access::OwnerHook` mantiene `extras[:owner]` (seeds, consola y E2E) y suma `extras[:owner_invitation]` (correo y
      nombre), que crea la invitación `org_owner` en la misma transacción de la provisión;
    - el dueño activa su 2FA al aceptar; su secreto va a tablas nuevas, `user_totp_credentials` y `user_backup_codes`, sin
      tocar `users`.
14. **Un solo dueño:**
    - **a lo sumo uno** lo impone la BD: un `CONSTRAINT TRIGGER … DEFERRABLE INITIALLY DEFERRED` sobre `memberships` cuenta los
      `org_owner` de la organización (con join a `roles.key`) al final de la transacción;
    - **al menos uno, una vez aceptado**, lo impone el servicio: nadie quita ni degrada al dueño salvo por
      `Access::TransferOwnership`, que bloquea la fila de la organización;
    - no se agregan columnas a `organizations` ni a `memberships`.
15. **Transferir la propiedad:**
    - solo a un miembro actual de la organización;
    - se confirma escribiendo el nombre de la organización y con el TOTP del dueño actual;
    - el anterior queda como `org_admin`;
    - un dueño sin 2FA lo activa antes de transferir;
    - no requiere el consentimiento del receptor.
16. **Etiquetas de los roles en la UI:** Dueño, Administrador de la organización, Gerente de empresa, Gerente de sucursal,
    Recepción y Profesional. La columna 2FA del listado de usuarios solo muestra el estado («Activa» o «Sin activar») hasta
    que M4.02 la exija.
17. **Sidekiq Web y Flipper UI** se montan en `/platform/sidekiq` y `/platform/flipper`, detrás de un constraint de rutas que
    valida una sesión completa de staff. Si el constraint no se cumple, la ruta no existe y responde 404. La sesión Rack que
    necesiten se añade solo en esos montajes. Primero se hace un spike (2–3 h), porque la app es `api_only`.
18. (El 2026-12-23 M4.01a se dividió a su vez en M4.01a1 y M4.01a2.) **Se divide el hito** en M4.01a (back-office, staff, 2FA, soporte; ~24 h) y M4.01b (invitaciones, usuarios y roles,
    propiedad; ~18 h). El TOTP sale de M4.02. Dependencias nuevas aceptadas: `rotp`, `rqrcode` y `flipper-ui`.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| App de back-office separada | Aísla el bundle y el origen | Se descartó por creer que duplicaba el despliegue. **Adoptada el 2026-12-23** en [ADR-0050](0050-back-office-como-app-aparte-en-su-propio-subdominio.md) |
| El operador como un rol más de `users` | Un solo login | Un empleado de la plataforma no es miembro de ningún tenant; mezclaría la matriz con permisos globales y un error de rol abriría todos los tenants |
| Rol `BYPASSRLS` dentro del grant (lo que decía 04) | Lecturas sin `SET LOCAL` | El grant es por organización: `with_context` como `app_user` ya aísla; el bypass agranda la superficie y acopla M4.01 con M4.03 |
| Soporte con escritura («impersonar») | Resuelve más casos sin el dueño | Ley 787 y trazabilidad: el negocio debe hacer sus cambios; solo lectura se prueba con la BD |
| PII visible en soporte | Menos clics | La mayoría de los casos no necesita el teléfono; revelar auditado deja rastro de cada dato visto |
| Auditar las lecturas en `audit_events` de la org | Una sola tabla | Un GET corre en transacción `READ ONLY`; escribir dentro rompería la barrera |
| Columna `organizations.owner_membership_id` | Invariante con una FK | Cambia el esquema de una tabla existente; el trigger y el servicio bastan |
| Solo servicio con lock, sin trigger | Sin SQL nuevo | Un camino que escriba memberships sin pasar por el servicio rompería el invariante sin que la BD lo note |
| Token de invitación firmado (`MessageVerifier`) | Sin búsqueda por digest | No se revoca ni se rota sin una lista negra; sin `organization_id` legible no se puede abrir el contexto con RLS |
| Endpoint público «pedir reenvío» | Autoservicio | Permite usar el sistema para mandar correos a terceros; quien invitó reenvía con un clic |
| Columnas TOTP en `users` | Menos tablas | Cambia el esquema de una tabla existente; las tablas nuevas lo evitan |

## Consecuencias

- **Positivas:**
  - El onboarding de un piloto se hace en minutos desde el back-office, con el mismo servicio que los seeds y la consola.
  - El staff no tiene ningún camino para escribir en un tenant mientras da soporte, y cada lectura queda registrada.
  - RLS sigue significando algo en M4.03: el soporte no lo salta.
  - El dueño entra por invitación, con 2FA desde el primer día, y nunca hay dos dueños.
- **Negativas / costos aceptados:**
  - Un segundo duck type de principal (`StaffSupport`) que debe seguir a `Principal::User`; lo sostiene la spec de contrato.
  - Dos tablas globales con `organization_id` exentas del guardián, con su motivo escrito.
  - El listado de organizaciones es un lector cross-tenant más que M4.03 debe adaptar.
  - Dos cookies `__Host-` en el mismo origen.
  - Hasta que exista un proveedor de correo en staging (M4.04), las invitaciones solo se ven en Mailpit.
- **Qué obliga a hacer:**
  - Request specs del 404 uniforme (sin sesión, con sesión de panel, con sesión de staff pendiente).
  - La spec de rutas que exige autenticación y el cop `Ceiba/AuthorizationSkips` deben conocer a `Api::Platform::BaseController`:
    sus rutas cuentan como autenticadas por su concern, no por `skip_authorization!`.
  - Spec de que toda escritura en soporte falla en la BD.
  - Spec del trigger (dos dueños fallan; la transferencia en una transacción pasa).
  - Re-ejecutar los tests de grants y del listado con RLS activo en M4.03.
- **Resuelto por el desarrollador (2026-12-21), Mi cita de una organización suspendida:** sigue abierta para las citas ya
  reservadas; permite ver y cancelar y no permite reprogramar (que es reservar). La decisión 11 mantiene los recordatorios, y
  su enlace no lleva a una página cerrada. Ver
  [M4.01a2](../milestones/F4-preparacion-pilotos/M4.01a2-organizaciones-soporte-y-auditoria.md#decisiones-resueltas).
- **Resuelto por el desarrollador (2026-12-21), invitar a un par:** no; un `company_manager` o un `branch_manager` invita solo
  roles por debajo del suyo, en su alcance. Ver
  [M4.01b](../milestones/F4-preparacion-pilotos/M4.01b-invitaciones-usuarios-y-propiedad.md#decisiones-resueltas).
- **Seguimiento:** [M4.01a1](../milestones/F4-preparacion-pilotos/M4.01a1-app-de-backoffice-staff-y-2fa.md), [M4.01a2](../milestones/F4-preparacion-pilotos/M4.01a2-organizaciones-soporte-y-auditoria.md),
  [M4.01b](../milestones/F4-preparacion-pilotos/M4.01b-invitaciones-usuarios-y-propiedad.md),
  [M4.02](../milestones/F4-preparacion-pilotos/M4.02-seguridad-completa.md) (fuerza el 2FA a `org_owner` y `org_admin`) y
  [M4.03](../milestones/F4-preparacion-pilotos/M4.03-activacion-rls.md).

## Cuándo revisarla

- Más de ~200 organizaciones, o un listado que tarda más de 500 ms: pasar el listado a una vista resumen o a una función
  `SECURITY DEFINER`.
- Un caso de soporte frecuente que exige escribir: diseñar una acción concreta y auditada, nunca una escritura general.
- Más de un operador por turno, o un operador externo: roles de staff (hoy todos los `PlatformStaff` pueden lo mismo).
