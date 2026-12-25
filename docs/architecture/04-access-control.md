# 04 — Control de acceso

> **Implementado en M0.08** (`packs/platform/access`); la sección "Implementación (M0.08)" al final resume lo real y los desvíos. Decisiones: [ADR-0007](../adr/0007-pundit-sobre-cancancan.md), [ADR-0008](../adr/0008-permisos-como-datos.md), [ADR-0016](../adr/0016-credenciales-por-superficie.md). Hitos: M0.07, M0.08, M4.01a1, M4.01a2, M4.01b, M4.02. Operador de plataforma: [ADR-0049](../adr/0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md).

## Tres capas que no se sustituyen entre sí

| Capa | Pregunta | Dónde |
| --- | --- | --- |
| Autenticación | ¿Quién eres? | `platform/identity` (sesiones), `platform/access` (API keys) |
| Tenancy | ¿De qué organización es esta request? | `platform/tenancy` ([03](03-multi-tenancy.md)) |
| Autorización | ¿Puedes hacer **esta** acción sobre **este** recurso, en **este** alcance? | Pundit + `platform/access` |

## Principal

> **Contrato con la auditoría y la idempotencia (M0.11, implementado):** todo principal expone `actor_type` e `id`. `Access::Principal` los define (`actor_type` = `kind.to_s`: `user`, `system`, `api_key`, `public_token`; `id` = nil si no tiene identidad propia) e `Identity::Principal::User` declara `user`. `Audit` e `Idempotency` los usan tal cual y **lanzan `ArgumentError` si un principal no declara `actor_type`** (no se deriva del nombre de la clase). `PlatformStaff` y `StaffSupport` (M4.01a1 y M4.01a2) declaran `platform_staff`.

La autorización nunca pregunta "¿puede el **usuario**…?" sino "¿puede el **principal**…?":

```
Access::Principal
  ├── User(user, memberships)            panel (cookie de sesión)
  ├── ApiKey(id, organization_id, scopes) integraciones (Bearer)
  ├── PublicToken(token, appointment)    cliente final con enlace firmado (alcance mínimo)
  ├── System                             jobs internos
  ├── PlatformStaff(staff)               operador de plataforma: acciones sin grant del back-office (M4.01a1)
  └── StaffSupport(staff, grant)         operador en modo soporte: solo lectura de una organización (M4.01a2)
```

Todos responden a la misma interfaz: `can?(permission_key, scope) → bool`.

La reserva pública (M3.02) corre **sin principal** (`Current.principal` es nil): no hereda permisos de nadie. Al no haber actor,
`Appointments::Book` registra la cita con `created_by_type = system`, como los jobs internos; el origen lo distingue
`source = public_booking`. Un principal propio para el visitante anónimo es una decisión pendiente si la auditoría lo pide.

## Permisos como datos

```
permissions          (key PK, module_key, description)          ← declarados por los manifiestos
roles                (id, key, scope_level, system BOOL)                  ← sin organization_id hasta los roles personalizados (P3)
role_permissions     (role_id, permission_key)
memberships          (id, organization_id, user_id, role_id, company_id NULL, branch_id NULL)
```

- **Las claves de permiso** siguen `<modulo>.<recurso>.<accion>`: `appointments.appointment.create`, `platform.branding.update`, `platform.reports.consolidated`.
- Los **manifiestos** de cada pack declaran sus permisos y el registro los sincroniza en la tabla `permissions` en cada despliegue. Un permiso usado en una policy y no declarado hace **fallar los tests**.
- `roles.system = true` son las plantillas de plataforma (sembradas, `organization_id NULL`). Los roles personalizados por organización (P3) serán filas con `organization_id`: **el diseño ya lo admite sin cambiar código**.
- `memberships` lleva columnas explícitas con FKs reales y `organization_id` (tenant + RLS). El CHECK de coherencia:

```sql
CHECK (
  (scope_level = 'organization' AND company_id IS NULL AND branch_id IS NULL) OR
  (scope_level = 'company'      AND company_id IS NOT NULL AND branch_id IS NULL) OR
  (scope_level = 'branch'       AND company_id IS NOT NULL AND branch_id IS NOT NULL)
)
```

(`scope_level` se denormaliza desde el rol para poder expresar el CHECK.)

**Reemplaza** al `UserRole(user_id, role_id, scope_id)` de los planes originales: aquel no tenía tipo de alcance ni integridad referencial.

## Resolución de permisos efectivos

- El permiso efectivo es la **unión** de los permisos de todos los memberships del usuario **cuyo alcance contiene** el recurso:
  - un membership de organización cubre todas sus empresas y sucursales;
  - uno de empresa cubre todas sus sucursales;
  - uno de sucursal, solo esa sucursal.
- Se calcula una vez por request y se memoriza en el principal: una consulta con `JOIN` a `role_permissions`, sin N+1.
- Además, el **módulo** del permiso debe estar **activo** en la empresa del recurso ([05](05-module-system.md)). Un permiso de `appointments` en una empresa sin el módulo = denegado.
- `/api/v1/me` devuelve los permisos efectivos por alcance para que el frontend **refleje** (no decida) qué mostrar.

## Pundit

```ruby
class Appointments::AppointmentPolicy < Access::BasePolicy
  def create? = can?("appointments.appointment.create", context_scope(:branch))
  def update? = can?("appointments.appointment.update", context_scope(:branch)) ||
                (can?("appointments.appointment.update_own", context_scope(:branch)) && own_appointment?)

  class Scope < Access::BasePolicy::Scope
    # `read` sees the branch's agenda; `read_own` (the professional) only their own appointments.
    def resolve = ...
  end
end
```

- `Access::BasePolicy` niega todo por defecto; cada policy vive **en su pack**.
- Prohibido preguntar por nombres de rol (`role == "receptionist"`) o `current_user.admin?`. Un linter custom lo detecta.
- `verify_authorized` y la verificación de `policy_scope` corren como `after_action` en `Api::BaseController` (no en `ApplicationController`: solo la API autoriza): un endpoint sin autorización falla en los tests.

## Catálogo de roles (plantillas de sistema)

| Rol | Alcance | Para qué |
| --- | --- | --- |
| `org_owner` | organización | Dueño del contrato: cobro, alta de empresas, transferencia de propiedad |
| `org_admin` | organización | Administración global, sin cobro ni borrado de la organización |
| `company_manager` | empresa | Responsable del negocio: catálogo, profesionales, branding, reportes de su empresa |
| `branch_manager` | sucursal | Responsable de una ubicación: agenda, personal, clientes de esa sucursal |
| `receptionist` | sucursal | Opera la agenda: crear, mover, cancelar, check-in |
| `professional` | sucursal | Su agenda, bloqueos propios, completar o marcar no-show |

`client` **no** es un rol: es el principal `PublicToken`, que no entra al panel.

## Matriz de permisos (versión corregida)

| Recurso / acción | org_owner | org_admin | company_manager | branch_manager | receptionist | professional |
| --- | --- | --- | --- | --- | --- | --- |
| Organización: ver/editar | ✅ | ✅ | — | — | — | — |
| Organización: cobro, borrar, transferir | ✅ | — | — | — | — | — |
| Empresas: crear/editar | ✅ | ✅ | ver la suya | **ver la suya** (lectura) | **ver la suya** (lectura) | **ver la suya** (lectura) |
| Sucursales: crear/editar | ✅ | ✅ | ✅ (su empresa) | ver la suya | **ver la suya** (lectura) | **ver la suya** (lectura) |
| Módulos de la empresa: activar/desactivar | ✅ | ✅ | — | — | — | — |
| **Branding** | — | **✅** | ✅ | — | — | — |
| Servicios y precios (`appointments.service.read` / `.manage`) | — | — | CRUD | ver | ver | ver |
| Override de duración por sucursal (`appointments.service.override_duration`) | — | — | ✅ | ✅ | — | — |
| Override de **precio** por sucursal (`appointments.service.override_price`) | — | — | ✅ | **—** | — | — |
| Profesionales (`appointments.professional.read` / `.manage` / `.assign` / `.read_own`, [ADR-0034](../adr/0034-horarios-ausencias-y-permisos-de-profesionales-y-recursos.md)) | — | — | CRUD | ver, asignar a su sucursal (solo profesionales sin sucursal o ya en la suya) | ver | ver su perfil |
| Teléfono y correo del profesional (`ProfessionalPolicy#contact?` = `appointments.professional.manage`, [ADR-0043](../adr/0043-rediseno-v2-del-panel.md)) | — | — | ver y editar | — (`null`) | — (`null`) | — (`null`, tampoco los propios) |
| Recursos (`appointments.resource.read` / `.manage`) | — | — | CRUD | CRUD de su sucursal | ver | ver |
| Horarios (`appointments.schedule.read` / `.manage` / `.read_own`) | — | — | ✅ | ✅ | ver | ver el propio |
| Ausencias (`appointments.time_off.read` / `.manage` / `.manage_own`) | — | — | ✅ | ✅ (de los asignados a su sucursal) | ver | las propias |
| Clientes (`platform.customer.read` / `.create` / `.update` / `.archive` / `.import`; rutas por sucursal, [ADR-0033](../adr/0033-autorizacion-y-pii-de-clientes-y-servicios.md), [ADR-0042](../adr/0042-importacion-csv.md)) | — | — | ver, crear, editar, archivar, **importar CSV** | ver, crear, editar, archivar, **importar CSV** | ver, crear, editar, archivar | solo el nombre completo del cliente de sus propias citas, en el listado de la agenda ([ADR-0041](../adr/0041-nombre-del-cliente-en-la-agenda.md)); sin acceso al recurso cliente |
| Citas (`appointments.appointment.read` / `.read_own` / `.create` / `.update` / `.update_own`, [ADR-0038](../adr/0038-ciclo-de-vida-de-la-cita.md)) | conteos | conteos | CRUD | CRUD | CRUD | las propias: verlas en su agenda (`read_own`), su detalle y notas, confirmar, check-in, completar y no-show (`update_own`); no cancela ni reprograma |
| Reportes | consolidado (conteos) | consolidado (conteos) | su empresa | su sucursal | — | — |
| Usuarios: invitar | cualquier rol (incl. `org_admin`) | roles de empresa y sucursal | staff de su empresa | staff de su sucursal | — | — |
| API keys | ✅ | ✅ | — | — | — | — |

- **Resumen del negocio** (`…/appointments/summary`): pide `appointments.appointment.count` y **incluye los ingresos**. Como el
  permiso no sube de sucursal a empresa, la ruta de empresa suma solo las sucursales donde la persona puede contar. Un operador
  en modo soporte no lo tiene (403).

**Cambio de M0.08 (decisión de producto, "lectura de su alcance"):** todo rol con membership puede **leer** (datos básicos: nombre, zona horaria, dirección, moneda, estado) la sucursal y la empresa a las que pertenece. Motivo: el personal opera la agenda de una sucursal y necesita esos datos. Es solo lectura —crear/editar sigue según la matriz— y un membership de sucursal **no** da lectura de las sucursales hermanas. Las celdas en negrita son el cambio respecto a la matriz original.

Correcciones respecto a `plans/`: `org_admin` **sí** edita branding (la decisión ya lo decía; la matriz no). Se añade la fila de módulos y la de API keys.

**Reglas de composición**

- Deny by default: lo que no está en la matriz, se niega.
- `org_owner` y `org_admin` ven reportes consolidados **solo como conteos**; el acceso del operador de plataforma a datos personales para soporte es just-in-time, de solo lectura y auditado (M4.01a2, ver [Operador de plataforma](#operador-de-plataforma)).
- Invitaciones sin doble aprobación: invita quien tenga un rol de gestión en el alcance de destino. Cambiar un rol y quitar un acceso siguen la misma regla; nadie invita a `org_owner` (la propiedad solo se transfiere) y el dueño no se degrada ni se quita salvo por transferencia. Claves: `platform.membership.read` / `.invite` / `.manage` y `platform.organization.transfer` (M4.01b, [ADR-0049](../adr/0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md)).
- **Contacto del profesional (M2.07):** `phone` y `email` son PII. Solo los lee quien tiene `appointments.professional.manage`
  en la empresa (hoy, `company_manager`); para cualquier otro rol el `show` de empresa y las respuestas de `create`/`update`
  los devuelven `null`. El listado (`index`), `show_in_branch`, las asignaciones y `PUT …/services` usan el serializer sin
  contacto: las claves ni siquiera existen. La auditoría registra el nombre del campo cambiado, nunca el valor, y
  `filter_parameters` oculta `:phone` y `:email` en los logs.
- **Teléfono del cliente en el detalle de la cita (M2.09):** no cambia la matriz. El panel lo pide al recurso cliente
  (`GET …/branches/:branch_id/customers/:id`, `CustomerPolicy#show?` = `platform.customer.read` en la sucursal) solo si el
  principal tiene ese permiso; el listado de la agenda sigue con `customer_name` como único dato del cliente
  ([ADR-0041](../adr/0041-nombre-del-cliente-en-la-agenda.md)). El `professional` no ve el teléfono ni la ficha, y su
  panel no hace la petición ([ADR-0043](../adr/0043-rediseno-v2-del-panel.md), enmienda del 2026-11-30).

> La matriz se codifica como **datos** (seed de `role_permissions`) y como **tabla de casos** en la suite de autorización ([12](12-testing-strategy.md)). Si ambas divergen, los tests fallan.

## Operador de plataforma

> Decisiones: [ADR-0049](../adr/0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md) y [ADR-0050](../adr/0050-back-office-como-app-aparte-en-su-propio-subdominio.md) (app aparte). Se implementa en [M4.01a1](../milestones/F4-preparacion-pilotos/M4.01a1-app-de-backoffice-staff-y-2fa.md) y [M4.01a2](../milestones/F4-preparacion-pilotos/M4.01a2-organizaciones-soporte-y-auditoria.md).

- Tabla `platform_staff` **separada** de `users`: un empleado de la plataforma no es miembro de ningún tenant.
- Login separado, en `admin.<dominio>`, con su tabla `platform_sessions`, su cookie (`ceiba_platform_session`) y 2FA TOTP obligatorio. El back-office es la app `apps/backoffice`, con su propio origen: el panel nunca recibe la cookie del staff. `/api/v1/platform/*` existe solo en ese host y responde `404` a quien no es staff, con o sin sesión (salvo `/api/v1/platform/auth/*`).
  - **Implementado en M4.01a1** (`packs/platform/backoffice`): sesión en dos pasos (la pendiente vale 10 min y solo para `auth/mfa*`; verificar la revoca y emite otra; la completa caduca a los 30 min sin actividad o a las 12 h), TOTP y 8 códigos de respaldo de un uso, y `Access::Principal::PlatformStaff`, que niega todo permiso de panel. Las rutas de grants, soporte y organizaciones de los puntos siguientes llegan con M4.01a2.
- **Sin grant** (`Principal::PlatformStaff`): listar organizaciones, provisionar, módulos por empresa, suspender y reactivar, la invitación del dueño, Sidekiq Web y Flipper UI. Escribe datos de un tenant pero no lee PII de sus clientes; lo que escribe en una organización se audita en sus `audit_events` con `actor_type = platform_staff`. El listado es un lector cross-tenant explícito (`Backoffice::OrganizationDirectory`, en `AllowedFiles` de `Ceiba/TenantBypass`).
- **Con grant** (`Principal::StaffSupport`): acceso a datos de un tenant solo mediante un **grant just-in-time**, `platform_access_grants(staff_id, organization_id, reason, expires_at, revoked_at)`, de 30 min, 1 h o 4 h y con motivo; se conserva 12 meses. Permisos sintéticos: todas las claves registradas con acción `read`, en alcance de organización.
- **Entrada al panel:** el back-office genera un código de un solo uso (60 s) y el panel lo canjea por `ceiba_support_session`, una sesión atada a ese grant. Se corta si el grant vence o se revoca, o si el operador cierra su sesión o se desactiva.
- **Solo lectura y SIN bypass de RLS:** el grant abre `Tenancy.with_context(organization:, read_only: true)` como `app_user`; la política `tenant_isolation` aísla la organización del grant. Todo verbo de escritura responde `403 platform.support_read_only` y la transacción `READ ONLY` de la BD es la segunda barrera. (Antes decía que el grant usaba el rol con bypass: lo enmienda ADR-0049.)
- **PII enmascarada:** teléfono y correo de los clientes salen enmascarados (`principal.masks_pii?`); revelarlos es un `POST` de `/api/v1/support/*` y queda auditado.
- **Auditoría global `platform_audit_events`** (append-only): login y 2FA del staff, grants, cada lectura en soporte (`support.viewed`) y cada PII revelada (`support.pii_revealed`, sin el valor). Se escribe en su propia transacción, antes del contexto de solo lectura, y falla cerrado.

**Métricas de los pilotos (M4.06b):** el operador ve, sin grant, conteos y porcentajes de cada organización activa, y cambia o quita las ausencias que el negocio declaró (queda en sus `audit_events`). No hay datos de clientes, nombres del equipo ni ingresos, por eso no exige entrar como soporte. El equipo activo se cuenta sin saber quién ([ADR-0053](../adr/0053-uso-diario-del-equipo-solo-en-conteos.md)).

### Soporte de solo lectura (`Access::Principal::StaffSupport`, M4.01a2)

El operador que entra como soporte es un principal aparte: tiene todos los permisos `*.read` sobre **una** organización (la del
grant), ninguno de escritura, y ve los datos de contacto enmascarados. Sus peticiones abren el contexto en solo lectura y cada
una queda en `platform_audit_events` (`support.viewed`) antes de leer. Comparte con `Principal::User` el módulo
`Access::MembershipChecks` y su spec de contrato.

**Provisional (decisión pendiente del desarrollador):** en soporte las notas del cliente no se devuelven (`notes: null`, y el
panel dice que están ocultas), el motivo de las ausencias tampoco (`reason: null`, con el mismo aviso) y el listado rechaza
el filtro por teléfono. Es la opción más protectora mientras se decide; no
cambia el ADR.

## API keys

Ver [11-security §API keys](11-security.md#api-keys). Pertenecen a la organización, tienen scopes `read:<modulo>` / `write:<modulo>`, y su principal se evalúa con el mismo Pundit: un scope se traduce a un conjunto de permisos del módulo. Además, un controlador tiene que declarar con `accepts_api_key!` cada acción que admite claves ([ADR-0051](../adr/0051-claves-de-api-por-declaracion-expresa-y-sin-datos-de-clientes.md)): tener el permiso no basta.

## Implementación (M0.08)

Pack `platform/access` (depende de `tenancy` e `identity`). Lo que existe y cómo se usa:

### Datos

| Tabla | Tipo | Notas |
| --- | --- | --- |
| `permissions` | **global** | PK `key`; CHECK `<modulo>.<recurso>.<accion>` y que la clave empiece por su `module_key` |
| `roles` | **global** | `key` única, `scope_level` (CHECK), `system`; UNIQUE `(id, scope_level)` para la FK compuesta de memberships |
| `role_permissions` | **global** | PK `(role_id, permission_key)`, FKs con `ON DELETE CASCADE` |
| `memberships` | **tenant** (`create_tenant_table`) | FKs: `users`, `(role_id, scope_level) -> roles`, `(organization_id, company_id) -> companies`, `(organization_id, company_id, branch_id) -> branches`; CHECK `chk_memberships_scope`; UNIQUE `NULLS NOT DISTINCT (organización, usuario, rol, empresa, sucursal)` |

- **Por qué esas tres son globales y no tenant:** son el catálogo de la plataforma (los permisos los declaran los packs, los roles de sistema son plantillas iguales para todos). El guardián de tablas tenant (`Database::TenantTables.inconsistencies`) exige que "tiene `organization_id`" y "tiene política `tenant_isolation`" sean lo mismo: por eso estas tablas **no tienen `organization_id`** y `memberships` sí es tenant. Lo comprueba `packs/platform/access/spec/db/access_schema_spec.rb`.
- **Desvío:** `roles` no lleva `organization_id NULL` todavía. Una columna `organization_id` habría obligado a registrar `roles` como tabla tenant (y la suite de aislamiento la trata como tal), y una tabla mixta —filas globales y filas de una organización— necesita una política RLS propia (`organization_id IS NULL OR = tenant`). Cuando lleguen los roles personalizados (P3) se decide entonces: la columna con esa política, o una tabla tenant aparte. Hoy `roles.system` es siempre `true`.
- **Sucursal coherente con su empresa:** la FK compuesta `(organization_id, company_id, branch_id) -> branches` necesita un UNIQUE en `branches (organization_id, company_id, id)`; lo añade una migración de tenancy (`uq_branches_organization_id_company_id_id`, `CONCURRENTLY`). La base impide un membership de sucursal con la empresa equivocada.
- `scope_level` se denormaliza desde el rol (`before_validation` del modelo) y la FK `(role_id, scope_level)` impide que lo contradiga.

### Permisos: registro y sincronización

- `Access.register_permissions(module_key, "clave" => { description:, roles: [...] })`: lo llaman los packs desde `config.to_prepare` (sobrevive a la recarga de desarrollo; volver a registrar un módulo **reemplaza** lo que declaró). Valida formato de clave, prefijo = módulo, roles de sistema conocidos y claves repetidas entre módulos (`ArgumentError`).
- Los **roles que reciben cada permiso van en la declaración**: la matriz es dato. La parte de plataforma está en `packs/platform/access/config/initializers/platform_permissions.rb` (organización, empresa, sucursal, módulos, branding, usuarios, API keys, reportes consolidados). Solo organización, empresa y sucursal (lectura) tienen endpoint en M0.08; el resto se declara ya para que la matriz sea completa.
- `Access.sync!` lleva el registro a la base (permisos, 6 roles de sistema, `role_permissions`), es **idempotente** y el registro es la fuente de verdad (lo no declarado se retira). Corre en cada despliegue: `bin/rails access:sync`, encadenado a `db:migrate`, `db:prepare` (que no invoca `db:migrate`) y al inicio de `db:seed`; como paso explícito de release es `bin/rails access:sync`. **Red de seguridad:** un registro vacío (un proceso que no cargó los packs) lanza `Access::SyncRefused`, y cualquier *retirada* de permisos o concesiones exige `ACCESS_SYNC_ALLOW_PRUNE=1` (o `allow_prune: true`); sin la autorización aborta sin cambiar nada y lista lo que retiraría. Solo añadir nunca la necesita. Un `pg_advisory_xact_lock` serializa despliegues simultáneos. La suite lo ejecuta una vez en `before(:suite)` (`spec/support/access_catalog.rb`).
- **Criterio 8 (permiso usado y no registrado):** (a) en ejecución, `can?`/`reach` con una clave sin registrar lanza `Access::UnknownPermission` (un bug, nunca una denegación silenciosa; sale como 500); (b) estáticamente, `lib/ci/policy_permissions.rb` escanea `packs/*/*/app/policies/**` y `spec/lib/ci/policy_permissions_spec.rb` falla si alguna policy usa un permiso que no está en `Access.permission_keys`.

### Principal y permisos efectivos

- `Access::Principal` es la interfaz (`can?(key, scope)` y `kind`): `User` (memberships), `System` (todo permiso registrado), y `ApiKey(id, organization_id, scopes)` (M4.02b), con los permisos de sus scopes en el alcance de su organización y con los datos de contacto enmascarados. `PublicToken(id, appointment_id)` (M3.04) también niega todo
  permiso: las rutas de Mi cita no consultan la matriz, el enlace firmado es la capacidad y su alcance es una sola cita
  (ver [11 §Enlaces firmados](11-security.md#enlaces-firmados-cliente-final)).
- `Access::Scope` (organización | empresa | sucursal, con sus ids) es lo que las policies pasan a `can?`; los modelos de otros packs son privados, así que se pasan ids.
- `Principal::User#activate!(organization_id)` hace **la única consulta de permisos de la request** (un `LEFT JOIN` de `memberships` con `role_permissions`, acotado por el tenant) y deja los datos en un `Access::Grants` inmutable. Después `can?`, `reach`, `member?`, `sees_company?` no tocan la base (`principal_user_spec`: 1 consulta al activar, 0 en 250 `can?`).
- **Lectura ascendente (`from_descendants: true`):** un permiso de lectura de un alcance superior puede declararse así para que un membership de **sucursal** lo ejerza también sobre la **empresa** de su sucursal (hoy `platform.company.read`, decisión de producto de M0.08). `Grants` lo guarda aparte (`@upward_company_keys`): no hace *visibles* las sucursales hermanas ni da ningún otro permiso de empresa.
- **Alcances de sucursal verificados:** `Grants#allows?` no confía en el `company_id` del `Scope`: con un membership de empresa, la sucursal debe ser de ESA empresa (precargadas en la misma consulta con un `JOIN` a `branches`; las creadas después se verifican con una consulta memorizada). Un `Scope.branch(company_id: A, branch_id: B1)` forjado no obtiene los permisos de A.
- Cobertura jerárquica: org ⊃ empresa ⊃ sucursal. Un permiso de **organización** solo lo cubre un membership de organización (uno de empresa no cubre "la organización").
- **Solo cuenta la organización activa** (criterio 4): un scope de otra organización, o un principal sin activar, niega.
- `Principal::User#reach(key)` (`Access::Reach`: toda la organización / empresas / sucursales) alimenta los `Scope` de las policies con una condición SQL en vez de preguntar fila por fila.
- `Principal::User#organization_ids` (selector de contexto, `GET /organizations`) cruza tenants a propósito: vive en `Access::MembershipDirectory`, que lee con funciones `cross_tenant_*` `SECURITY DEFINER` porque RLS no deja ver otras organizaciones ([ADR-0052](../adr/0052-lecturas-entre-organizaciones-con-funciones-security-definer.md)).

### Del request al recurso

`Api::BaseController` incluye `Access::Authorization`, así que **todo** controlador de la API:

1. envuelve la identidad de la sesión en `Access::Principal::User`;
2. si la ruta trae `organization_id` (o el parámetro equivalente), resuelve el contexto con `Access::RouteContextResolver` **antes** de la acción;
3. verifica `verify_authorized` tras toda acción y `verify_collection_scoped` tras toda acción que no autorizó un **registro** concreto —autorizar una clase o una relación (cualquier acción de colección, se llame `index`, `search`...) exige además `policy_scope`—, **dentro** del contexto: si fallan, el error revierte la transacción (nada escrito sobrevive) y responde 500 sin el cuerpo. No hay que declarar qué acciones son de colección.

Orden de decisiones del resolvedor (`organizations/:organization_id/companies/:company_id/branches/:branch_id`):

| Situación | Respuesta |
| --- | --- |
| Organización inexistente, id que no es un UUID, o sin membership del principal | `404 resource.not_found` (idéntico: no revela existencia) |
| Organización **suspendida** y el principal es miembro | `403 access.organization_suspended` |
| Empresa/sucursal inexistente, de otra organización/empresa, o fuera del alcance de sus memberships | `404 resource.not_found` |
| Visible, pero la policy niega la acción | `403 access.forbidden` |

- **Organizaciones suspendidas (decisión M0.08):** `Tenancy.with_context` las acepta (es tenancy, no autorización); el resolvedor las rechaza con 403 para sus miembros en **toda** ruta bajo la organización (incluido su `show`), pero `GET /organizations` las sigue listando con `status: "suspended"` para que la SPA lo explique. A quien no es miembro se le sigue respondiendo 404: la suspensión no revela que existe. Los jobs (que no pasan por rutas) no se ven afectados; si un job debe omitir organizaciones suspendidas lo decide él (M0.09/M0.13).
- Un controlador cuyo recurso **es** la organización/empresa/sucursal declara qué parámetro la identifica: `route_context organization: :id` (así `organizations#show` valida el membership igual que una ruta anidada).
- **El contexto sale SOLO de `request.path_parameters`** (lo que el router extrae de la ruta), nunca de `params`: una query `?organization_id=` o un cuerpo no pueden fijarlo (`route_params_spec.rb`). Una sucursal sin empresa en la ruta es 404.
- Una acción que de verdad no autoriza (login, sesión, logout) declara `skip_authorization!(reason:, only:)`: el motivo y `only:`/`except:` son obligatorios (no existe el skip de todo un controlador), la lista queda en `authorization_skips` y `spec/requests/api/authorization_spec.rb` **recorre las rutas reales** y la compara con una allowlist con motivo (hoy: las cuatro acciones de `SessionsController`). El cop `Ceiba/AuthorizationSkips` prohíbe cualquier otro modo de saltarse la verificación (`skip_after_action :verify_*`, `skip_authorization`, `skip_policy_scope`, redefinir las verificaciones).
- **La acción entera corre dentro de la transacción de `Tenancy.with_context`.** Consecuencias: (1) una transacción abierta durante toda la request (aceptable en lecturas cortas; vigilar endpoints largos, llamadas externas y jobs encolados dentro de la acción); (2) la guarda `transaction_open?` de `Events.publish` ([06](06-events-and-jobs.md)) **pierde valor** en estas rutas: siempre pasa, así que ya no avisa de un olvido; la disciplina de publicar junto al cambio de datos es del caso de uso. **Los GET/HEAD corren en una transacción de SOLO LECTURA** (`with_context(read_only: true)` → `SET TRANSACTION READ ONLY`, solo el contexto más externo la fija): una escritura accidental en una lectura falla en la base (`read_only_requests_spec.rb`).

### Policies de organización, empresa y sucursal

Viven en **`access`** (`Access::OrganizationPolicy`, `CompanyPolicy`, `BranchPolicy`) y no en `tenancy`: `access` depende de `tenancy` (resuelve el contexto y registra el hook) y `packwerk validate` rechaza los ciclos. Los controladores las pasan con `policy_class:` / `policy_scope_class:`. Sus controladores también viven en `access` (`Api::V1::Access::*`); `tenancy` expone para ello `Tenancy::Directory` (solo lectura: `organizations_for(ids)`, sin `Organization.all`; registros y relaciones `readonly`: guardar o borrar UN registro lanza `ReadOnlyRecord`, pero **las relaciones no impiden escrituras masivas** (`update_all`/`delete_all`/`readonly(false)`) y `Tenancy::Context` exige modelos reales, así que no son value objects; el cop `Ceiba/DirectoryWrites` detecta esas escrituras fuera de tenancy, sobre cadenas que parten de `Tenancy::Directory`) y los serializers públicos. **Las policies de los módulos de negocio sí viven en su pack** y heredan de `Access::BasePolicy` (deny by default: todas las acciones `false`, `Scope#resolve` = `none`).

| Endpoint | Autorización |
| --- | --- |
| `GET /api/v1/organizations` | `index?` para cualquier usuario; el Scope lista las organizaciones con membership. **Excepción documentada del selector de contexto:** devuelve un *resumen* (`id`, `name`, `status`: `OrganizationSummary`), no la organización completa; el detalle (razón social, país, fechas) exige `platform.organization.read` |
| `GET /api/v1/organizations/:id` | `platform.organization.read` (owner, admin); el resto, `403` |
| `GET .../companies` · `GET .../companies/:id` | `platform.company.read` (todo rol con membership, para su propia empresa); el Scope lista solo las alcanzadas |
| `GET .../companies/:company_id/branches` · `.../branches/:id` | `platform.branch.read`; el Scope: empresas alcanzadas más sucursales alcanzadas |
| `POST .../companies/:company_id/branches` | `platform.branch.create` sobre la sucursal que se crearía en la empresa de la ruta |
| `PATCH .../companies/:company_id/branches/:id` | `platform.branch.update` (`org_owner`, `org_admin`, `company_manager`); `branch_manager`, `receptionist` y `professional` reciben `403`, y una sucursal de otra empresa, `404` |

Con la decisión "lectura de su alcance", `receptionist` y `professional` leen su sucursal y su empresa y `branch_manager` también su empresa; ninguno lee sucursales hermanas ni la organización (`GET /organizations/:id` es solo de `org_owner`/`org_admin`: 403 para el resto). `GET /api/v1/me` (M0.09, [05](05-module-system.md#implementación-m009)) devuelve lo que la SPA necesita.

### Pruebas y linter

- **Harness de la matriz** (`packs/platform/access/spec/authorization_matrix/matrix_spec.rb`, corre en `bin/ci backend-test`): la matriz de plataforma copiada a mano como tabla de casos; compara (1) los datos sembrados, (2) el motor `can?` para 6 roles × 16 permisos × {organización, empresa propia/ajena, sucursal propia/hermana/ajena} y (3) la API real (404/403/200) para 6 roles × empresa propia/ajena × sucursal propia/hermana/ajena, el `show` de la organización por rol, el **contenido filtrado de los listados** (empresas y sucursales de A y de B) y un usuario de **otra organización** (404 en todo). Si el seed o el motor divergen de la tabla, falla.
- **Cop `Ceiba/AccessPolicyRoles`** (`lib/rubocop/cop/ceiba/`, `backend-lint`): en `packs/*/*/app/policies` prohíbe `admin?`, `role`/`roles`/`has_role?`/`memberships`... (también vía `send`/`public_send`/`__send__`), `instance_variable_get`, y cualquier literal que sea una clave de rol de sistema, incluidas las formas partidas (`"org_" "owner"`, `"org_#{x}"`, `"a" + "b"`).
- **Cop `Ceiba/AuthorizationSkips`**: en los controladores, ver arriba; además detecta asignar `@_pundit_*`, `define_method`/`alias_method`/`undef_method` sobre las verificaciones. `AccessPolicyRoles` detecta también `method(:role)`, `instance_eval`/`instance_exec` y `%w[org_ owner].join`.
- **`from_descendants`** solo se acepta en permisos de lectura (acciones `read`, `list`, `show`, `view`); en uno de escritura `register_permissions` lanza `ArgumentError`.
- **Escáner de permisos** (`lib/ci/policy_permissions.rb`, con Prism): además de los literales no registrados, toda llamada a `can?`/`reach` cuyo primer argumento no sea un literal de cadena es una violación (no se puede verificar).
- Para un rol nuevo de sistema hay que tocar `Access::SYSTEM_ROLES`, el cop (lista `ROLE_KEYS`) y la matriz del spec: es a propósito.

### Alta de una organización con dueño

`Tenancy::ProvisionOrganization.call(organization:, company:, branch:, extras: { owner: })`. `extras` es un Hash que Tenancy **no interpreta**; llega congelado a los hooks en `result.extras` (sin `extras:` todo funciona como antes). El hook `Access::OwnerHook` (clave `:access_owner`, registrado en `config.to_prepare`) espera `owner` = `Identity::Principal::User` (lo que devuelve `Identity::ProvisionUser.call(email:, full_name:, password:)`), crea el membership `org_owner` **en la misma transacción** y un `owner` de otro tipo revierte todo. Sin `owner` la organización nace sin dueño (el alta con invitación llega con M4.01b: `extras[:owner_invitation]` crea la invitación `org_owner` en la misma transacción y la organización queda sin dueño hasta que se acepta). `Access::GrantRole.call(user:, role_key:, organization:, company: nil, branch: nil)` es el camino público para el resto de concesiones (seeds; invitaciones en M4.01).

### Invitaciones, equipo y propiedad (M4.01b)

- **Invitación** (`invitations`): un rol en un alcance para un correo, 7 días, un solo uso; solo se guarda el SHA-256 de la
  parte aleatoria del token. El enlace es `/invitacion/<organization_id>.<secreto>`. El correo lo envía un suscriptor de
  `platform.invitation_requested.v1`, que es quien genera el token: nunca viaja en el outbox.
- **Aceptar** crea la cuenta (o usa la sesión del mismo correo) y la membership. Después del candado se comprueba que quien
  invitó todavía puede dar ese rol en ese alcance; si no, responde como revocada (`410 invitation.revoked`) y no crea nada.
  Las del operador de plataforma no se revalidan. **Provisional**, pendiente de confirmación del
  desarrollador.
- **Dueño:** la invitación `org_owner` solo la crea el operador (alta o consola); queda pendiente hasta que activa el 2FA.
- **Equipo** (`GET …/members`): solo lo que alcanza `platform.membership.read`. En soporte se ven los correos de miembros e
  invitados enmascarados, sin acciones ni revelado (**provisional**).
- **Un solo dueño:** el trigger diferido `enforce_single_org_owner` sobre `memberships` rechaza un segundo `org_owner`
  venga de donde venga. La transferencia (nombre de la organización y TOTP del dueño actual) promueve y degrada a
  `org_admin` en una transacción, bajo el candado de la organización.
- **Claves antiguas:** `platform.user.invite` y `platform.organization.transfer_ownership` siguen registradas, sin uso,
  hasta que un despliegue pueda podarlas (**pendiente**).

### Módulos y permisos (M0.09)

- **`Access.module_gate`**: el permiso de un módulo exige además que el módulo esté activo en la empresa del alcance ([05](05-module-system.md#implementación-m009)). access no depende de modules (ciclo): `platform/modules` instala un gate (`gated?`, `active_companies_by_module`) al arrancar. `Principal::User#can?`/`reach` lo consultan; la consulta es perezosa, **una por principal** y no se hace al activar ni para permisos `platform.*` (el spec de "UNA consulta al activar" sigue en pie). Sin contexto de tenancy el gate niega.
- Nuevas piezas públicas: `Access.with_context(principal:, organization_id:, company_id:, branch_id:, read_only:)` (el resolvedor de rutas para endpoints sin contexto en la ruta, como `/me`), `Principal::User#module_active?`, `#permission_keys_in(company_id:, branch_id:)` y `#company_permission_keys_in(company_id:)` (solo las claves del alcance de la empresa, sin las de memberships de sucursal).
- Los manifiestos registran sus permisos con `Access.register_permissions` (los roles salen de su `role_grants`) y `Access.sync!` los lleva a la base con todas sus salvaguardas; `bin/rails modules:sync` valida los manifiestos y delega en `access:sync`.
- Allowlist de skips: se añadió `Api::V1::Modules::MeController#show`.
