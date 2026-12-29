# 08 — Frontend

> Decisiones: [ADR-0013](../adr/0013-monorepo-y-mismo-origen.md), [ADR-0014](../adr/0014-calendario-gratuito-con-adaptador.md), [ADR-0015](../adr/0015-reserva-publica-app-separada.md), [ADR-0025](../adr/0025-branding-en-companies.md). Hitos: M0.01, M0.12, M2.02, M2.04, M3.02.

## Workspace

```
frontend/                      pnpm workspace
  apps/
    panel/                     SPA del staff (escritorio y tablet primero)
    booking/                   reserva pública (móvil primero, 3G)
    backoffice/                back-office del operador de plataforma, en admin.<dominio> (M4.01a1)
  packages/
    ui/                        design system: primitivas (shadcn/ui), tokens, componentes compuestos
    api-client/                cliente generado desde OpenAPI (M0.06: openapi-fetch, ApiError, unwrap) + CSRF automático y hooks de TanStack Query (M0.12)
    branding/                  tema por empresa: CSS vars, validación de contraste, fallback (M2.04; aún no existe)
    i18n/                      configuración de i18next y catálogo es-NI (M0.12)
    config/                    tsconfig, eslint, prettier y vitest compartidos + medición del presupuesto de bundle
  e2e/                         Playwright sobre Docker Compose (M0.12)
```

Las dependencias entre paquetes son explícitas en cada `package.json`. Una app nunca importa archivos de otra app.

## Stack

| Necesidad | Elección | Nota |
| --- | --- | --- |
| Build | Vite | — |
| Lenguaje | TypeScript `strict` | Sin `any` implícito |
| Router | **React Router 8.5.1 (modo data)** | Decidido en M0.12 con una prueba corta ([ver abajo](#router-decisión-de-m012)) |
| Estado del servidor | TanStack Query | El estado de la API **no** se copia a stores globales |
| Estado de UI | Estado local + contexto; Zustand solo si se justifica | — |
| Formularios | react-hook-form + zod | Esquemas zod alineados con los errores `422` de la API |
| Estilos | Tailwind + shadcn/ui | Componentes copiados al repo (`packages/ui`), no una dependencia opaca |
| Fechas | `date-fns` + `@date-fns/tz` | Siempre con la zona de la **sucursal**, nunca la del navegador. Un solo formato en el panel: «9:00 a. m.» y «lun 14 dic 2026» ([ADR-0043](../adr/0043-rediseno-v2-del-panel.md)) |
| Selectores de fecha y hora | `react-day-picker` (el `Calendar` de shadcn/ui, carga diferida) para la fecha; `TimeField` y `DurationField` propios sobre Radix `Popover` | Sin inputs nativos de fecha u hora ([ADR-0043](../adr/0043-rediseno-v2-del-panel.md), desde M2.05) |
| Agenda | `AgendaView` propio sobre `@event-calendar/core` 5.19.0 (MIT, elegida en M2.02) | Ver abajo |
| i18n | react-i18next, locale `es-NI` | Todos los textos se extraen desde el día 1 |
| Tests | Vitest + Testing Library + MSW; Playwright para E2E | [12](12-testing-strategy.md) |

## Panel: arquitectura

```
apps/panel/src/
  app/                 bootstrap, providers, router raíz, layout
  platform/            auth, selector de contexto, sesión, /me, gates de permiso, errores
  modules/
    appointments/
      index.ts         manifiesto del front: rutas lazy, navegación, permisos requeridos
      routes/          páginas (contenedores)
      components/      presentacionales del módulo
      api/             hooks específicos (sobre packages/api-client)
  shared/              utilidades sin dominio
```

- **Container/presentational:** las páginas (`routes/`) obtienen datos y manejan efectos; los componentes reciben props y son puros y testeables.
- **Registro de módulos:** `modules/registry.ts` importa estáticamente los `index.ts` de cada módulo. Al arrancar, `/api/v1/me` dice cuáles están activos y qué permisos hay. El router monta **solo** las rutas de los módulos activos (lazy, un chunk por módulo) y la navegación se filtra por permiso.
- **Gates:** `<Can permission="appointments.appointment.create">` y `useCan()` solo **reflejan**; el backend es el que decide.
- **Selector de contexto:** organización → empresa → sucursal. Si el usuario solo tiene uno de cada nivel, el selector no se muestra. Cambiar de contexto invalida la caché de TanStack Query.
- **Errores:** `@ceiba/api-client` ya entrega el error tipado (`ApiError { status, code, errors, requestId }`, M0.06; ver [07](07-api-contract.md#generación-del-contrato-y-del-cliente-typescript)). Un `ApiError` con `code` se traduce por i18n; un `401` lleva al login; un `403` muestra una pantalla de permiso; un `409` en la agenda refresca y avisa "el horario ya no está disponible".

## Implementación (M0.12)

Versiones fijadas: React Router 8.5.1, TanStack Query 5.107.1, Tailwind 4.3.5, `radix-ui` 1.8.1 (paquete unificado de Radix), i18next 27.1.0 + react-i18next 18.0.1, react-hook-form 7.91.0 (con su validación nativa; zod + `@hookform/resolvers` se añaden cuando haya esquemas compartidos con los `422`, no antes: pesaban en el arranque), sonner 2.0.8 (el "toast" de shadcn/ui), lucide-react 1.70.0, MSW 3.0.4 y Playwright 1.65.0. TypeScript 7.0.2 en apps y en `ui`/`i18n`/`e2e`; 6.0.3 solo donde ya estaba (`config`, `api-client`; ver [07](07-api-contract.md)).

### Router: decisión de M0.12

Prueba de ~15 min (build de Vite con una ruta lazy y un loader en cada router): ambos parten el módulo en un chunk aparte y pesan lo mismo (React Router 99.7 KB gzip, TanStack Router 95.4 KB). Se eligió **React Router en modo data** porque el criterio que pesa aquí es **montar rutas a partir de `/api/v1/me` en tiempo de ejecución** (los módulos activos dependen de la empresa), y eso encaja con `useRoutes` sobre una lista que se calcula con los datos del contexto; el árbol de TanStack Router es estático y su tipado fuerte de rutas se pierde justo en esa parte dinámica. Los loaders tipados no se necesitan: los datos viven en TanStack Query. No hay ADR (el hito lo pide solo si se elige TanStack Router). Se revisa si el panel gana rutas estáticas con muchos parámetros de búsqueda tipados (agenda, F2).

### Estructura del panel

```
apps/panel/src/
  main.tsx, styles.css          arranque (Sentry de M0.13, createApp, estilos)
  app/
    create-app.ts               compone i18n, cliente de la API (con su CsrfStore), QueryClient y router; un panel por llamada (testeable)
    app.tsx                     providers: i18n, QueryClient, ApiClient, RouterProvider, Toaster
    router.tsx                  /login y la zona privada: RequireSession -> Workspace -> (inicio | ModuleRoutes)
  platform/
    auth/                       login-page, require-session, return-path (ruta de retorno sin open redirect)
    me/ , permissions/          MeProvider/useMe y <Can>/useCan
    context/                    ContextProvider (qué se le pide a /me), ContextSelector (contenedor) y ContextMenu (presentacional)
    errors/                     global-errors (política de errores) y status-pages (403, 404, inesperado, RouteError)
    shell/                      AppShell (layout), UserMenu, HomePage, Workspace (carga /me) y ModuleRoutes
  modules/
    registry.ts, types.ts, lazy-page.tsx
    appointments/index.tsx      manifiesto del front (rutas y navegación con sus permisos)
    appointments/routes.tsx     páginas placeholder (el chunk del módulo)
  test/                         MSW, fixtures de /me y renderApp (el panel completo contra una API simulada)
```

### Registro de módulos

`modules/registry.ts` importa estáticamente solo el **manifiesto** de cada módulo (`index.tsx`); las páginas se cargan con `import()` desde `lazyPage(...)`. Tres funciones puras sobre `/me`: `activeModules(me)` (los activos que este front conoce), `routesFor(me)` (rutas de módulos activos cuyo permiso tiene el usuario) y `navigationFor(me)` (ítems con permiso **y** ofrecidos por `navigation` de `/me`). Una URL de un módulo inactivo, o sin permiso, cae en «no encontrado» (como el 404 que daría el backend). Vite emite cada módulo en `assets/module-<clave>-<hash>.js` (`chunkFileNames` en `vite.config.ts`); `app/build.test.ts` lo verifica con el manifest del build (criterio 6).

### Contexto

`ContextProvider` guarda lo que se le pide a `/me` (vacío = el último contexto usado por la cookie `ceiba_context` o el primero disponible). Cambiar de contexto llama a `queryClient.removeQueries` sobre todo lo que no sea la sesión: se descarta, no se invalida, para que **nunca** se vea un dato de la organización anterior mientras llega el nuevo. El selector pide organizaciones, empresas y sucursales (máx. 100 por nivel, el tope de la API); muestra solo los niveles con más de una opción y se oculta si no hay nada que elegir; las organizaciones suspendidas aparecen deshabilitadas (elegirlas daría 403 en `/me` y dejaría al usuario sin selector).

### Errores (política global, `platform/errors/global-errors.ts`)

| Caso | Qué pasa |
| --- | --- |
| `401` (salvo `auth.invalid_credentials`) en cualquier consulta o mutación | Se descarta toda la caché y se va a `/login?next=<ruta actual>`; tras entrar vuelve ahí. `next` solo admite rutas internas |
| `403` / `404` en una consulta | `throwOnError`: la pantalla de permiso / «no encontrado» (`RouteError`) |
| `409`, `403`, `429`, `5xx` o fallo de red en una **mutación** | Aviso (toast) con el mensaje por `code`; el `409` usa un aviso amarillo ("la información cambió…") |
| `400`/`422` en una mutación | Lo muestra el formulario (`errors[]`); sin aviso global |
| Reintentos | Nunca en `4xx`; hasta 2 en `5xx`/red |

**Modo híbrido de rutas.** El router de datos define las rutas estáticas (`/login`, la zona privada y las páginas de inicio) y las rutas de los módulos activos se resuelven **dentro** de la ruta comodín `*` con `useRoutes` (`ModuleRoutes`), porque dependen de `/me` y no se conocen al crear el router. No se migró a `patchRoutesOnNavigation` porque obligaría a conocer `/me` antes de la primera navegación y a duplicar la lógica de permisos en el router; se revisa si los módulos ganan loaders. Hay **dos límites de error**: el de la zona privada (`RouteError withLogout`: un fallo de la sesión o de `/me` no deja layout y solo cabe salir) y uno **dentro del layout** (un `403`/`404`/error de una página sustituye a la página y deja visibles la navegación y el selector). El selector de contexto va en su propio límite silencioso: si fallan sus listas, desaparece sin tirar la cabecera.

**Convención de datos.** Toda query de negocio vive bajo `MeGate` (dentro de `Workspace`) o lleva el contexto en su `queryKey`. Cambiar de contexto descarta TODA la caché que no sea la sesión; una query con una clave global que se montara fuera de `Workspace` sobreviviría al cambio y mostraría datos de la organización anterior.

El mensaje sale de `errors:code.<code>` (i18n); si el `code` no está traducido, del estado HTTP. Nunca del `message` del servidor.

### packages/ui y tokens

Tailwind 4 + componentes de shadcn/ui copiados al repo, **solo los que usa el hito**: `Button` (con `loading` y `asChild`), `Input`, `Label`, `Form*` (react-hook-form, errores asociados con `aria-describedby` y `role="alert"`), `Dialog`, `DropdownMenu`, `Toaster` (Sonner), más `AppLayout`/`NavItem`/`PageHeader`/`StatusPage`/`LoadingState`/`CeibaMark`. Los textos los recibe el componente por props (el paquete no conoce i18n). Tokens en tres capas con los nombres semánticos de shadcn/ui y `--brand-*` como lo que M2.04 sobrescribe por empresa: ver [ADR-0031](../adr/0031-tokens-de-diseno-en-tres-capas.md) (incluye la trampa de que el branding se escribe en `:root`). Tipografía: Bricolage Grotesque (titulares) y Figtree (cuerpo), autoalojadas con Fontsource (cumplen la CSP `font-src 'self'`). Foco visible, `prefers-reduced-motion` respetado, enlace "Saltar al contenido", navegación con `aria-current="page"` y, bajo `md`, la navegación pasa a una fila deslizable bajo la cabecera.

### Componentes del rediseño v2 (M2.05)

Base de [ADR-0043](../adr/0043-rediseno-v2-del-panel.md) para M2.06–M2.08. Reciben sus textos y sus formatos por props (el paquete sigue sin conocer i18n): la app pasa `formatClock`, `formatPlainDate` y los `t(...)`. En el panel no se repiten en cada uso: `platform/forms/branch-fields.tsx` exporta `BranchDatePicker` (calcula «hoy» con la zona de la sucursal), `BranchTimeField` y `BranchTimeRangeField` con todo eso ya fijado. **Excepción deliberada:** los nombres de mes y de día del calendario salen del locale `es` de `react-day-picker`, que vive dentro del chunk diferido del calendario; pasarlo por props lo metería en el código de la app. Los valores son siempre texto de pared de la sucursal, nunca un `Date` del navegador.

| Componente | API | Notas |
| --- | --- | --- |
| `AppLayout` | sin cambios de props | Alto fijo: el marco es `h-svh overflow-hidden`, la barra lateral no se mueve y `<main>` (`#contenido-principal`) es un bloque con `overflow-y-auto`: cualquier pantalla se desplaza dentro de la hoja sin tocarla. No hay scroll de documento |
| `PageFrame` + `PageBody` | `div` con `className` | Opcional, para encabezado fijo y cuerpo con scroll propio (agenda, tablas largas): `<PageFrame><PageHeader …/><PageBody>…</PageBody></PageFrame>`. `PageBody` es la única región que se desplaza |
| `ContextPanel` | `anchorTop?` (px, por defecto 16) y `eyebrow?` (M2.09) | Flotante (desde M2.09, [ADR-0043](../adr/0043-rediseno-v2-del-panel.md), enmienda de la elección 3): **tarjeta compacta** de 20 rem (320 px) anclada arriba a la derecha del contenedor de la hoja (`relative`), a `anchorTop` px del borde superior y a 16 px del derecho; su **alto es el de su contenido**, con tope `100% − anchorTop − 16 px`, y solo el cuerpo (`data-slot="context-panel-body"`, `overflow-y-auto`) se desplaza al superarlo; el pie (`data-slot="context-panel-footer"`) queda fijo. No le quita ancho a la hoja y nunca la recorre de arriba abajo. La agenda pasa como `anchorTop` el borde superior de su grilla, medido con `ResizeObserver` (`AgendaPanelAnchorContext`), para no tapar «Llegadas» ni «Nueva cita», como el prototipo. Las fichas de catálogo ya no lo usan: desde M4.08 son un modal ([ADR-0054](../adr/0054-ficha-de-catalogo-en-modal-y-ausencias-por-dia-completo.md)). `eyebrow` va sobre el título (la insignia de estado del detalle de la cita) y no entra en el nombre accesible. Sigue no modal, con Escape dentro del panel, foco de vuelta y `aria-expanded`/`aria-controls`. Una pantalla no lo abre por su cuenta |
| `FormDialog` | `open`, `onOpenChange`, `title`, `description?`, `closeLabel`, `note?` (línea corta al inicio del pie: qué guarda el botón o en qué paso va el flujo; M2.07), `children` (el formulario, `id={formId}`) `leading?` (M2.10: avatar; solo cuando se pasa, el encabezado es avatar + título + `description` como subtítulo y los diálogos sin él no cambian), `leadingShape?` (M4.08: redondo para personas, cuadrado redondeado para cosas), `roomy?` (M4.08: las medidas de la ficha de catálogo), `saveBlocked?` (M4.08, en pestañas: el botón se ve apagado con `aria-disabled` y el formulario dice por qué), `recordChrome?` (M4.08, solo en `FormScreen`: flecha de volver y el botón de guardar solo, sin insignia ni «Cancelar») y una de tres formas: **pasos** (`steps: {id,label,optional?}[]`, `step`, `stepsLabel`, `onBack`, `onSkip?`, `formId`, `backLabel`, `skipLabel`, `continueLabel`, `finishLabel`, `pending?`), **pestañas** (`tabs: {id,label}[]`, `tab`, `onTabChange`, `tabsLabel`, `dirty`, `formId`, `saveLabel`, `pending?`, `confirmTitle`, `confirmDescription`, `discardLabel`, `keepLabel`) o **simple** (`footer?`) | Grande (`sm:max-w-3xl`), encabezado y pie fijos, cuerpo con scroll (`data-slot="form-dialog-body"`), foco atrapado (Radix). Continuar/Guardar son `type="submit" form={formId}`: el `onSubmit` de la app valida, guarda y decide avanzar. Con `dirty`, cambiar de pestaña o cerrar (X, Escape, fondo) pide confirmar con `ConfirmDialog`. Un solo botón de guardar visible. Los popovers de los campos (lista de horas, calendario) se montan dentro del modal por `PortalContainerContext`: fuera de él, el bloqueo de scroll del modal congelaría su lista |
| `TimeField` | `value` (`"HH:mm"` o `""`), `onChange`, `onBlur?`, `formatClock`, `listLabel`, `min="00:00"`, `max="23:59"`, `step=15`, `options?` (lista dada en lugar de la calculada) y `allows?(clock)` (qué hora escrita se acepta), ambos de M4.08, `aria-*`, `id`, `name`, `disabled`, `ref` | Combobox de WAI-ARIA sobre Radix `Popover`: ↑/↓ mueven la opción activa, Enter o salir confirman, Escape cierra la lista (sin cerrar el modal). Se escribe «9», «930», «930p», «2:15 p. m.» (`parseClock`, sin sufijo = 24 h); se aceptan minutos fuera del paso. Lo inválido o fuera de rango deja el texto a la vista marcado con `aria-invalid` y emite `""`, para que la validación del formulario bloquee el guardado (nunca queda guardada la hora anterior). Escape cierra la lista y, con la lista cerrada, cancela lo escrito. Un clic en cualquier otro sitio confirma lo escrito antes de que nadie reaccione a ese clic (un modal que decide si pedir confirmación ve `dirty` al día). Si el valor cambia desde fuera (otra hora, un `reset`), lo escrito se descarta |
| `TimeRangeField` | `value: {start,end}`, `onChange`, `startLabel`, `endLabel`, `formatClock`, `listLabel`, `aria-label?`, `fieldClassName?` | Dos `TimeField` en una franja compacta (la usa el editor de horarios); con `aria-label` es un grupo, sin él solo maqueta. No reordena un rango invertido (lo valida el formulario) |
| `DurationField` | `value` (min), `onChange`, `formatDuration`, `decreaseLabel`, `increaseLabel`, `presetsLabel`, `min=5`, `max=480`, `step=5`, `presets=[15,30,45,60,90]`, `presetsPlacement="beside"|"below"` y `formatPreset?` (M4.08: texto corto del atajo en el celular; el nombre accesible sigue completo) | −/+ deshabilitados en los límites; atajos con `aria-pressed`, solo los que caben en el rango |
| `DatePicker` / `DateRangePicker` | `value` (`"yyyy-MM-dd"` o `""`; rango `{from,to}` con `to: null` mientras falta el fin), `onChange`, `today` (hoy en la zona de la sucursal, `todayInZone`), `formatDate`, `placeholder`, `calendarLabel`, `previousMonthLabel`, `nextMonthLabel`, `loadErrorLabel`, `retryLabel`, `min?`, `max?`, `aria-*`, `id`, `ref` | Disparador liviano + calendario `react-day-picker` 10.0.2 cargado con `lazy` (`calendar.tsx`, nunca exportado por el barrel): semana desde el lunes, hoy con anillo, elegido relleno. Los días viajan como mediodía local, así que ninguna zona del navegador los corre. Rango: primer clic inicio, segundo fin; un clic anterior al inicio lo reemplaza; al completarlo se cierra. Si el chunk no descarga (un despliegue lo reemplazó, sin red), el aviso con «Reintentar» queda dentro del selector y no tumba la pantalla |
| `ConfirmDialog` | `open`, `onOpenChange`, `title`, `description`, `confirmLabel`, `cancelLabel`, `onConfirm` | Radix `AlertDialog` para preguntas que bloquean (descartar cambios) |
| `Popover` + `PopoverAnchor` + `PopoverContent` (M2.08) | Radix `Popover`; `PopoverAnchor` acepta `virtualRef` (`{ current: { getBoundingClientRect } }`) | Ancla el contenido a algo que React no pinta (un bloque dibujado por la librería de calendario). El contenido es `role="dialog"` y necesita `aria-label`; Escape lo cierra |
| `Tabs` + `TabsList` + `TabsTrigger` + `TabsContent` (M2.08) | Radix `Tabs` (`value`/`onValueChange` o `defaultValue`); `TabsList` con `aria-label` | Foco itinerante con flechas, Home y End y el cableado `tab`/`tabpanel`. Estilo subrayado por defecto (el de `FormDialog`); la ficha de cliente lo pasa a segmentado con `className` |
| `Badge` `variant="override"` (M2.08) | igual que `Badge` | El valor propio de una sucursal sobre el base de la empresa. Lee el token semántico `--override`/`--override-foreground` (paleta sacuanjoche), no un token de estado de cita |

**Formato único** ([ADR-0043](../adr/0043-rediseno-v2-del-panel.md)): `@ceiba/i18n` exporta `formatTime(instante, zona)` → «9:00 a. m.», `formatClock("21:30")` → «9:30 p. m.», `formatDate(instante, zona)` y `formatPlainDate("2026-12-14")` → «lun 14 dic 2026», y `formatDateTime` → «lun 14 dic 2026, 9:00 a. m.». Solo para grillas con eje de horas (M2.09, excepción de la elección 7): `formatShortClock("09:00")` → «9:00» y `formatClockRange("09:00", "10:00")` → «9:00 – 10:00»; el nombre accesible y el `title` de la tarjeta siguen con el formato completo. Para la página de horario (M2.10): `formatHourLabel(6)` → «6 a. m.» (eje), `formatCompactClockRange("08:00", "12:00")` → «8:00 – 12:00 p. m.» (sufijo solo al final) y `formatZoneLabel(zona, instante)` → «Hora de Managua (UTC−6)» (ciudad del IANA y desfase actual con `Intl`, «GMT» normalizado a «UTC»), con su forma corta «Hora de Managua». Normalizan a espacio duro (U+00A0) los espacios que inserta ICU (U+0020, U+00A0 o U+202F según el motor), así el texto es idéntico en Node y en los navegadores y nunca se parte. `shortClock` y `formatInZone` se retiraron.

**Guardia contra inputs nativos:** la regla `no-restricted-syntax` del config compartido rechaza `type="time"`, `type="date"` y `type="datetime-local"` (también `type={"date"}`) en `apps/*/src` y `packages/ui/src`, en el mismo bloque que las guardas de textos de UI (un segundo bloque con la misma regla las anularía). Probada en `packages/config/test/eslint.test.ts`.

### Catálogos en modal (M2.07, M4.08)

- **Crear, editar y leer en un modal central.** La fila de la tabla abre `CatalogRecordDetail`
  (`modules/appointments/components`, [ADR-0054](../adr/0054-ficha-de-catalogo-en-modal-y-ausencias-por-dia-completo.md)):
  un `Dialog` de 660 px con el subtítulo (categoría, estado, tipo o sucursal), los datos en baldosas, las secciones debajo
  (horario **resumido** con `ScheduleSummary`, próximas ausencias, valores de la sucursal) y un pie con lo que el rol puede
  hacer («Archivar» y «Editar …», o «Restaurar»). En el celular es una pantalla completa con la acción principal fija abajo
  y la secundaria en la barra superior. Editar reemplaza la ficha (nunca un modal sobre otro, salvo la confirmación de
  archivar) y al cerrar vuelve a ella. Quien solo lee (recepción) ve la insignia «Solo lectura» en lugar de «Nuevo …»,
  sin columna de acciones ni pie.
- **Ausencias.** Nacen como día completo: las medianoches de la zona de la sucursal (`lib/time-off-days.ts`, sin sumar
  24 horas) y en pantalla «Hasta» incluye el día. Por horas, solo se ofrecen las del horario efectivo de quien falta
  (`lib/time-off-hours.ts`, `lib/use-owner-hours.ts`); sin permiso o sin lectura del horario se ofrecen todas.
- **Formas del modal:** servicio y cliente, un paso (`footer` simple); recurso, dos pasos (datos y horario); profesional,
  **pasos** al crear (Perfil → Servicios → Sucursal y horario → Ausencias: «Crear y continuar» crea el registro y el resto
  se puede omitir con «Omitir por ahora») y **pestañas** al editar (una por sección que el rol puede escribir, con un
  solo botón de guardar en el pie). El pie usa `note` para decir qué se guarda («Se guarda solo la pestaña Perfil.») o
  dónde va el flujo («Paso 2 de 4. Puede completarlo después.»).
- **Una sola sucursal de trabajo: el selector global.** Se eliminaron `BranchPicker` y los `useWorkingBranch` por
  pantalla. Las pantallas que trabajan sobre una sucursal la leen con `useContextBranch()`
  (`platform/context/use-context-branch.ts`): la del contexto; con «Todas las sucursales», la única de la empresa si hay
  una, o `needsChoice` si hay varias, y la pantalla muestra `ChooseBranchNotice` para que el usuario elija arriba
  (Recursos, Clientes, la importación y la agenda). Servicios, con «Todas las sucursales», muestra los valores base sin la sección de la sucursal.
- Los selectores de servicios del profesional recorren todas las páginas del cursor (`useEveryActiveServiceQuery`); el
  límite de 100 por página del endpoint no cambia.

### i18n

`packages/i18n`: instancia **nueva** por `createI18n()` (nada global), catálogo `es-NI` tipado (una clave que no existe no compila) por namespaces (`common`, `auth`, `shell`, `errors`, `appointments`, `booking`, `branding`, `customers`, `imports`) y formatos `Intl` (`formatCurrency` escribe "US$" para el dólar porque CLDR da "USD" en es-NI; `formatDate/Time/DateTime` exigen la zona de la sucursal). **Regla de ESLint** `i18next/no-literal-string` (eslint-plugin-i18next 6.1.5, funciona con ESLint 10) en `apps/*/src/**/*.tsx` y `packages/ui/src/**/*.tsx`, modo `jsx-only`: revisa el texto JSX y los atributos que el usuario lee (`alt`, `title`, `label`, `placeholder`, `aria-label`, `aria-description`…); los tests quedan fuera. Probada en `packages/config/test/eslint.test.ts`.

**Carga por namespace.** El JS crítico lleva solo los namespaces del arranque del shell (`common`, `auth`, `shell`,
`errors`: login, layout y páginas de error). Los de pantalla o módulo (`appointments`, `branding`, `customers`,
`imports`, `booking`) son `import()` propios, uno por namespace, servidos por un backend de i18next dentro de
`createI18n` (`partialBundledLanguages`; sin dependencias nuevas). El patrón:

- **Cada ruta diferida registra sus namespaces** en `lazyPage(load, "Página", ["customers"])` (o en el manifest del
  módulo: `modules/appointments/index.tsx` pasa `["appointments"]` a todas sus páginas). El namespace se descarga **en
  paralelo** con el chunk de la ruta (`preloadNamespaces`) y la página no pinta hasta que la instancia lo tiene
  (`useTranslation(namespaces)` suspende dentro del mismo `Suspense`): nunca se ve una clave cruda. El parámetro es
  obligatorio; un módulo nuevo agrega su archivo en `locales/es-NI/`, su loader en `packages/i18n/src/index.ts` (el
  tipo exige uno por namespace que no sea de arranque) y lo registra en sus rutas.
- Un componente del shell (lo que viaja en el arranque) solo usa namespaces de arranque. Si una pantalla necesita textos
  de otro namespace (`t("x:...")` con prefijo), ese namespace va en la lista de su ruta.
- El tipado de claves sigue viendo el catálogo completo (`import type`), y `onMissingKey: "throw"` sigue fallando ante
  una clave inexistente o un namespace no cargado.
- **Tests:** `renderWithI18n` usa `createI18n({ onMissingKey: "throw", preload: "all" })`, porque monta componentes sin
  su ruta; los tests que montan el panel completo (`createApp`) recorren la carga real por ruta.
- **Booking** empaqueta su namespace en el arranque (`createBookingI18n`, con `bundled: { booking }` desde
  `@ceiba/i18n/locales/booking`, el único archivo del catálogo que el paquete exporta suelto): son unos cientos de bytes y pedirlo aparte sumaría un viaje de red antes del primer
  pintado en móvil.
- Lo fijan `packages/i18n/test/i18n.test.ts`, `apps/panel/src/modules/lazy-page.test.tsx` y
  `apps/panel/src/app/build.test.ts` (ningún texto de un namespace de módulo viaja en el JS crítico).

### CSRF y hooks en `@ceiba/api-client`

`createApiClient` instala un middleware: toda mutación lleva `X-CSRF-Token`; el token se captura del cuerpo de `POST /auth/login` y de `GET /auth/session` (que la SPA llama al arrancar), vive **solo en memoria** (`CsrfStore`) y se olvida al cerrar sesión o ante un `401`. Hooks base: `useSessionQuery`, `useMeQuery(contexto)`, `useOrganizationsQuery`, `useCompaniesQuery`, `useBranchesQuery`, `useLoginMutation` (con `meta.silent`: su error lo muestra el formulario), `useLogoutMutation` y `useLogoutAllMutation` (vacían la caché). `queryKeys` centraliza las claves.

### Presupuesto de bundle y E2E

- `apps/booking`: JS crítico (entrada + imports estáticos) **< 150 KiB gzip**, medido por `frontend/bin/ci-bundle` (etapa `frontend-bundle` de `bin/ci`, job de CI y `src/build.test.ts`). Hoy: **85.3 KiB** (React + i18next + la página base). `packages/config/bundle-budget.mjs` lee el manifest de Vite; los imports dinámicos no cuentan. Subir el umbral exige cambiar el ADR-0015.
- Panel: presupuesto de **220 KiB** gzip de JS crítico (medido **198.5 KiB** + ~10 % de margen al fijarlo; antes de la revisión eran ≈ 225 KiB). Se logró difiriendo Sentry (chunk propio, solo con DSN), quitando zod y el resolver del login (validación nativa de RHF) y cargando perezosamente el diálogo de «cerrar todas las sesiones». Los límites de ambas apps viven en `frontend/bundle-budgets.json` (una sola fuente; `bin/ci-bundle` los comprueba). **Ambos presupuestos miden solo JS** (ni CSS ni fuentes). El catálogo i18n se carga por namespace (ver [i18n](#i18n)): los textos de cada módulo viajan con su ruta.
- **Medición de M2.05 (panel):** 215.8 KiB antes (el crecimiento de M2.01–M2.04 ya había gastado casi toda la holgura de ~21 KiB que suponía ADR-0043) y **216.7 KiB** después (+0.9 KiB: textos de i18n, envoltorios del panel y el aviso de reintento del calendario). `react-day-picker` y su `date-fns` viajan solo en el chunk diferido del calendario (22.5 KiB gzip), lo fija `apps/panel/src/app/build.test.ts`. Quedan **~3.3 KiB**: lo que M2.06–M2.08 sumen al arranque debe ir diferido. Booking: 95.1 KiB.
- **Medición de M2.06 (panel):** 216.7 KiB antes y **217.3 KiB** después (+0.6 KiB). La librería del calendario, la vista en filas y la lista del celular siguen en chunks diferidos; lo que crece son los textos nuevos del catálogo i18n (que viaja entero en el arranque) y `PageFrame`/`PageBody`, que viven en `layout.tsx` y el build eliminaba mientras nadie los usaba. Quedan **~2.7 KiB**. Booking: 95.2 KiB (el mismo catálogo).
- **Medición de M2.07 (panel):** 217.3 KiB antes (main con M2.06) y **218.0 KiB** después (+0.7 KiB). La causa son los
  textos de i18n de los catálogos (modales, pasos, pestañas, solo lectura): el catálogo `es-NI` viaja en el bundle
  crítico. Los modales y el panel de detalle viven en los chunks de sus rutas. Quedan **~2 KiB**; la carga de i18n por
  namespace es la palanca siguiente. Booking: 95.7 KiB.
- **Carga de i18n por namespace (después de M2.07):** panel 218.0 KiB antes y **211.5 KiB** después (−6.5 KiB); booking
  95.7 KiB antes y **89.2 KiB** después (−6.5 KiB). Los textos nuevos de un módulo ya no engordan el arranque: crecen en
  el chunk de su namespace. Quedan **~8.5 KiB** de holgura en el panel.
- **Medición de M2.09 (panel):** 211.5 KiB antes y **212.0 KiB** después (+0.5 KiB: el `ContextPanel` compacto y la
  ranura del panel en el shell; `DropdownMenu`, que el menú de cuenta ya cargaba al arrancar, ahora sale en un chunk
  crítico propio porque también lo usa el detalle de la cita).
  `ResourceTimeGrid` viaja en el chunk diferido del adaptador de la agenda y `ResourceTimeline` sigue solo en el del
  editor de horarios. Quedan **~8 KiB**. Booking: 89.2 KiB.
- **Medición de M2.10 (panel):** 212.0 KiB antes y **213.3 KiB** después (+1.3 KiB: los chunks compartidos se
  reagrupan porque la grilla diferida del horario usa el `Switch` de `@ceiba/ui`). El editor en lista, el resumen y la
  ficha viven en los chunks de sus rutas. Quedan **~6.7 KiB**.
- **Medición de M2.11 (panel):** 213.6 KiB antes y **213.6 KiB** después (sin cambio): el modal de nueva cita viaja en el
  chunk diferido de la agenda y `build.test.ts` lo comprueba. Quedan **~6.4 KiB**. Booking: 89.2 KiB.
- **Medición de M2.12 (panel):** 213.6 KiB antes y **213.7 KiB** después (+0.1 KiB): el cálculo compartido, los avisos y
  los textos viajan en los chunks de sus rutas y del namespace `appointments`. Quedan **~6.3 KiB**. Booking: 89.2 KiB.
- **Medición de M4.08 (panel):** **217.2 KiB** (límite 220 KiB): la ficha, el formulario de ausencia y sus textos viajan en los chunks de las rutas y del namespace `appointments`. Quedan **~2.8 KiB**.
- **Medición de M4.06 (panel):** 216.4 KiB antes (main) y **216.6 KiB** con el Resumen (+0.2 KiB; la pantalla y sus piezas viajan en los chunks del módulo). Quedan **~3.4 KiB**. Booking: 114.5 KiB.
- **Inicio por permiso:** un módulo declara en `home` qué rutas pueden ser el inicio, en orden; `homeFor(me)` toma la primera que la persona tiene y la pinta en `/`, sin redirigir. Citas declara `agenda/summary` (quien puede contar citas) y luego `agenda`; sin ninguna, queda la rejilla de accesos.
- **E2E** (`frontend/e2e`, Playwright 1.65.0): el servicio `e2e` de `compose.yaml` (perfil `e2e`, imagen `infra/docker/e2e.Dockerfile` con la misma versión de Playwright, comprobado por `check-versions.sh`) comparte la red del proxy (`network_mode: service:proxy`) y entra por `http://localhost:8080`, igual que un navegador. Corre contra los seeds de demo. `make e2e` o `bin/ci e2e`; en GitHub, el job `e2e` solo en `main` (sube el reporte y las capturas como artefacto). Los tests no escriben datos y cada uno inicia su propia sesión. Funciona con cualquier `PROXY_PORT` (Caddy escucha y publica en el mismo puerto; verificado con 38080) y la imagen no lleva etiqueta fija, así que varios entornos pueden convivir. Dependen de los **límites de Rack::Attack de desarrollo** (1000 logins por IP/15 min, `backend/config/middleware/rate_limiting.rb`): una corrida inicia ≈ 10 sesiones. Sin reintentos por defecto (`E2E_RETRIES`; el job de `main` usa 1). Seeds: `ana@multi-org.ceiba.test` está en dos organizaciones (cambio de organización), `luis@` en dos empresas, `rosa@` y `recepcion@barberia-guegu` en una sola.

## `AgendaView`: calendario detrás de un adaptador

La vista de día por profesionales y recursos es la pantalla más usada. Desde [M2.09](../milestones/F2-agenda-interna/M2.09-agenda-con-horas-en-filas.md) muestra las **horas en filas** y los profesionales (o recursos) en **columnas**, con el plugin `ResourceTimeGrid` y scroll interno en los dos ejes (M2.06 la tuvo en filas con `ResourceTimeline`); la vista Semana muestra un profesional a la vez y en el celular la agenda es una lista por profesional con el mismo `AgendaViewProps` ([ADR-0043](../adr/0043-rediseno-v2-del-panel.md)). FullCalendar la ofrece solo en su plan **Premium** (licencia comercial), así que se descarta.

```ts
interface AgendaViewProps {
  date: PlainDate; timeZone: string;            // zona de la sucursal
  resources: AgendaResource[];                   // profesionales / sillas / salas
  events: AgendaEvent[];                         // citas y bloqueos
  businessHours: AgendaHours[];
  onSelectSlot(slot): void; onMoveEvent(e, to): void; onOpenEvent(e): void;
}
```

- La página habla **solo** con `AgendaView`; la librería concreta vive en `AgendaView/adapters/<lib>.tsx`.
- **Vista del día (M2.09):** `resourceTimeGridDay` con slots de 30 min, `columnWidth: "minmax(176px, 1fr)"` (opción de la librería en 5.19.0: las columnas llenan el ancho mientras caben; si no, scroll horizontal interno) y **64 px por hora en cómoda, 48 px en compacta** (`HOUR_HEIGHT` en `card-tier.ts`; la Semana queda en 64 px en las dos). El eje dice «8 a. m.». El nivel de cada tarjeta se decide por su **altura en píxeles** (`duración × altura por hora − 4`): cliente + servicio + franja desde 52 px, cliente + servicio desde 38 px, cliente desde 22 px, línea mínima debajo; nunca midiendo el DOM. Lo dibujado es `aria-hidden` y la tarjeta lleva una sola frase completa para lectores de pantalla y `title` («María José López, Corte y secado, 8:00 a. m. a 9:00 a. m., No asistió»); el estado se ve solo por color, borde y punto. La tercera línea es la franja corta «9:00 – 10:00» o, en Recursos, «Rosa Martínez · 9:00». Encabezado de columna con avatar, nombre, «5 citas · 6 h» y barra de ocupación (`role="meter"`, reservado ÷ horario del día, tope 100 %, vacía sin horario); esquina superior izquierda vacía. La columna de horas y los encabezados son `sticky` de la librería (no se les pone `position`). La línea de «ahora» es horizontal en `--destructive` y su etiqueta corta va en la columna de horas; la vista abre una hora antes de ahora. Horas cerradas y ausencias son bandas rayadas (`agenda-band`); la ausencia lleva su texto («Ausente desde las 2:00 p. m. · Cita médica», «Fuera de servicio …» en Recursos, `lib/agenda-bands.ts`). La tarjeta del detalle abierto lleva `aria-current="true"` y el anillo del primario; la selección no redibuja eventos (perdería la tarjeta que debe recibir el foco al cerrar). La semana sigue en `timeGridWeek`, un profesional a la vez.
- **Bandas con motivo y rechazo (M2.12):** cada banda cerrada se parte donde cambia el motivo y lleva su texto, `title` y nombre accesible: «Sucursal cerrada» (prioridad sobre el horario propio), «No atiende» (profesional) o «No disponible» (recurso con franjas propias), y las ausencias conservan su texto; `.agenda-band` muestra `cursor: not-allowed` y el nombre accesible termina en «, no se puede agendar». `dragConstraint`, `dateClick` y `eventDrop` consultan `refusalOf(slot, minutes)`, que la página arma con `refusalReason` (la cita entera contra bandas cerradas y ausencias, y su inicio contra ahora), y rechazan sin petición: el clic no abre «Nueva cita» y el soltar revierte con «No se puede agendar en un horario cerrado.» o «… en el pasado.». La vista Semana usa la misma lente y el mismo adaptador. Los manejadores salen en `agendaHandlers(get)` para probarlos sin geometría.
- **Reprogramar (M2.12):** `DayAndTimeFields` pasa `min` = hoy en la zona de la sucursal y `useSlotSelection` lleva a hoy un día inicial anterior; si el servidor responde `422` `in_the_past` (la lista quedó vieja), el formulario dice «Esa hora ya pasó. Elija otra.» y vuelve a pedir la disponibilidad.
- **Densidad fuera del contrato:** es una preferencia de presentación (por usuario, en `localStorage`) y llega al adaptador por `AgendaDensityContext`; `AgendaViewProps` no cambia.
- **Lista del celular:** `AgendaView` elige `adapters/agenda-list.tsx` cuando coincide `(max-width: 767.98px)`; consume el mismo `AgendaViewProps`, no descarga la librería de calendario y ofrece los huecos libres (`free-slots.ts`) de un profesional como botones que llaman a `onSelectSlot`. Mientras el horario de una fila no se conoce, la página la pasa cerrada (`closeUnknownHours`): la lista nunca ofrece como libre una hora que no sabe abierta.
- **Chips de estado y búsqueda:** los chips son leyenda y filtro (conmutadores que ocultan, como en M2.06, con conteo); la búsqueda «Buscar cliente o profesional» filtra en el cliente, sin peticiones, sin mayúsculas ni tildes, por nombre del cliente y del profesional, y solo **atenúa** (`dimmed`) lo que no coincide sobre lo que los chips dejan. Selección y atenuación viajan en cada `AgendaViewEvent`: `AgendaViewProps` no cambia.
- **Detalle de la cita (M2.09):** tarjeta compacta con la insignia de estado (`eyebrow`), el cliente como título, los pares Servicio / Horario / Profesional / Teléfono, la acción principal (la primera de `appointmentActions`) y «Reprogramar» en una fila, «Más acciones» (`DropdownMenu`) con las demás transiciones y «Cancelar cita», «Ver ficha del cliente» y «Notas de la cita» plegadas. El **teléfono** y el enlace solo existen con `platform.customer.read` en la sucursal; entonces se pide `GET …/customers/:id` (`useCustomerQuery` con `throwOnError: false`: un 403/404 dice «No disponible» sin tumbar la agenda). El `professional` no los ve ni hace la petición ([04-access-control](04-access-control.md)).
- **Encabezado (M2.09):** control segmentado «Profesionales | Recursos | Semana», día anterior/Hoy/siguiente, «Llegadas» con su conteo (sin insignia en 0) y «Nueva cita»; debajo, búsqueda, chips y densidad con dos íconos. «Próximas llegadas» es una lista compacta: hora en negrita, cliente, «servicio · profesional» y «Llegó».
- **Crear una cita (M2.11):** modal central sin pasos (`components/agenda/new-appointment/`), 1040 px con el resumen en vivo
  al lado; bajo 768 px, pantalla completa con barra fija. Lo abren «Nueva cita», el FAB, un hueco de la agenda y la ficha
  del cliente, que enlaza a `/agenda?customer=<id>` (la página lee el parámetro una vez y lo quita de la URL), así
  `platform/` no importa de `modules/`.
  - `useNewAppointment` guarda la selección y hace **una** consulta de disponibilidad por servicios + profesional + los 7
    días de la tira; los conteos y las horas salen de esa respuesta, agrupada por día de la sucursal
    (`new-appointment-model.ts`). El profesional y el recurso son los de la hora elegida, nunca calculados en el panel.
  - Al agendar se envía el `professional_id` concreto. Un `409` quita la hora, trae el aviso a la vista y conserva lo demás.
    El modal se cierra con el `201`, sin esperar a que la agenda se vuelva a leer.
  - Si no se sabe si se guardó (red o `5xx`), el formulario y el resumen quedan fijos en lo enviado, «Reintentar» reenvía el
    mismo cuerpo con la misma clave y el aviso pide revisar la agenda. La petición usa `networkMode: "always"`: sin conexión
    falla al momento, en vez de quedar en pausa y enviarse sola al volver la red.
  - La tira y «Otra fecha» empiezan en hoy **de la sucursal**, y en hoy no se ofrece una hora pasada ni una cuya preparación
    (`meta.buffer_before_minutes`) ya tendría que haber empezado.
  - Los servicios esperan los precios y duraciones de la sucursal. Si esa carga falla, las tarjetas no muestran ninguno y el
    total es solo el de la respuesta.
  - Un cliente archivado que el servidor restaura al crearlo se reconoce porque `created_at` y `updated_at` difieren: no se
    muestra «Nuevo» ni su historial.
  - Días, profesionales y horas son `RadioGroup` de `@ceiba/ui`.
- Criterios para elegir la librería en M2.02: licencia MIT o similar, vista diaria por recursos, drag & drop, buen manejo de zonas horarias, mantenimiento activo y peso.
- Si ninguna cumple, plan B: una vista diaria por recursos **propia** (grilla CSS), que para una vista de un solo día es razonable.
- **Elegida en M2.02: `@event-calendar/core`** (comparación en las [notas del hito](../milestones/F2-agenda-interna/M2.02-agenda-del-staff.md#notas-de-cierre)). El adaptador la hace correr en UTC y le entrega la hora de pared de la sucursal, así que nada depende de la zona del navegador. Vive en su propio chunk, que la página precarga junto con sus datos.
- Horarios y ausencias se piden cuando el navegador queda libre tras pintar las citas: sombrear lo cerrado no compite con el primer clic.
- **Ciclo de vida compartido (M2.08):** los dos adaptadores de la librería (la agenda y el editor de horarios) usan
  `modules/appointments/lib/use-event-calendar.ts`: `useEventCalendar(host, plugins, initialOptions)` monta el calendario
  una vez cuando terminó de destruirse el anterior (`calendar-teardown.ts`) y lo destruye al desmontar;
  `useCalendarOption(calendar, nombre, valor, compareKey?)` empuja una opción solo cuando cambia (por contenido con
  `compareKey`); `useCalendarRange` aplica `slotMinTime`/`slotMaxTime` en el orden que nunca deja un rango vacío;
  `useLatest` da a los callbacks que la librería guarda los props del último render. El DOM de sus callbacks sale de
  `lib/calendar-dom.ts` (`element`, `icon`).

## Editores de horarios (M2.08, M2.10, M2.12)

Dos presentaciones sobre el **mismo estado** (`useReducer` de `schedule-editor-state.ts` sobre las funciones puras de
`lib/schedule.ts`), las mismas validaciones (`slotProblem`, `validateSlots`) y el mismo `PUT …/schedule`
([ADR-0043](../adr/0043-rediseno-v2-del-panel.md), enmienda de la elección 10):

- **Bloques (`ScheduleEditor`)**, solo en la página de horario de la sucursal (`routes/branch-schedule-page.tsx`):
  miga «Sucursales / <sucursal>», «Horario de atención», chips de zona («Hora de Managua (UTC−6)») y total
  («6 días · 50 h por semana»), «Editar horario» o la insignia «Solo lectura».
  - **Vista:** `ResourceTimeline` con los siete días como filas y las horas en columnas, en un lunes de referencia y en
    UTC (horas de pared). Ventana de 6 a. m. a 9 p. m. que `windowOf` amplía si una franja cae fuera. El **ancho de la
    hora se recalcula del ancho de la grilla** (`ResizeObserver`) y el eje es propio, en porcentaje: la última hora toca
    el borde derecho, sin scroll ni ancho vacío. La cabecera de recurso de la librería se oculta. Celda de día de
    176 px con el nombre y «9 h · 2 franjas» o «Cerrado»; bloques en `primary/15` con borde `primary/35`, franja corta
    («8:00 – 12:00 p. m.») y duración; los días cerrados son una banda rayada «Cerrado»; leyenda Abierto / Cerrado.
  - **Edición:** interruptor «Abierto el <día>» (encender restaura las franjas que tenía al entrar en edición o crea
    9:00 a. m. – 5:00 p. m.), «Copiar <día> a otros días», «Copiar lunes a lunes–viernes», asas en los dos bordes,
    fantasma punteado al arrastrar en vacío, popover Desde / Hasta / «Quitar franja» / «Listo», pie fijo con
    «● Cambios sin guardar», «Descartar» y «Guardar horario». Guardar sin franjas pide confirmar. «Agregar franja» solo
    aparece con el foco (alta por teclado).
  - La librería y la grilla viajan en un chunk diferido (`build.test.ts` lo vigila).
- **Lista (`ScheduleListEditor`)**, en los modales de profesional y recurso (`OwnerScheduleTab`): un día por fila con
  interruptor «Atiende el <día>», franjas como pastillas compactas (`TimeRangeField variant="inline"`) con «Quitar
  franja», «+» punteado «Agregar franja», «No atiende» en el día apagado y el error en línea por día. Encabezado
  «Horario semanal en <sucursal>», chip corto de la zona, `BranchSwitcher` con más de una sucursal y «Usar horario de
  la sucursal» (lee el horario de la sucursal al pulsar, reemplaza las franjas sin guardar y pide confirmar si había).
  No importa la librería de calendario.
- **Resumen (`ScheduleSummary`)**, en los paneles de lectura del catálogo: `summarizeWeek` agrupa días consecutivos con
  las mismas franjas («Lun–Vie: 8:00 a. m. – 12:00 p. m., 1:00 p. m. – 6:00 p. m.», «Dom: Cerrado»); sin franjas, una
  sola línea «Sin horario».
- **Horario efectivo (M2.12):** `lib/effective-schedule.ts` es la única implementación (`effectiveRanges`, `effectiveWeek`,
  `boundsOf`, `outsideRanges`, `clipDay`, `closedReasons`, `sameCoverage`; `refusalReason` vive en `lib/agenda-bookability.ts`); `effectiveRanges(branch, own, ownerKind, weekday)` es la única entrada pública por día y la agenda, el editor y el
  detalle calculan con ella. La lista pide el horario de la sucursal al abrir el paso o la pestaña (`scheduleQuery`, la
  misma clave de caché que la agenda y la página de horario) y lo pasa como `branchSlots`: cada campo de hora queda
  limitado a la apertura y el cierre de ese día (`min`/`max`), la franja fuera de la sucursal muestra su aviso («Fuera del
  horario de la sucursal (abre …)/(cierra …)/(cerrada de … a …)») y el día ofrece «Ajustar el <día> al horario de la
  sucursal», que recorta sus franjas con «Deshacer» hasta el siguiente cambio. Guardar se bloquea mientras un día tenga
  horas antes de la apertura, después del cierre o en un día cerrado; una franja que solo toca el almuerzo de la sucursal
  se guarda con su aviso. Un día con franjas en una sucursal cerrada dice «La sucursal cierra este día»; un día apagado
  dice «No atiende» (profesional) o «No disponible» (recurso) con el interruptor deshabilitado. Si el horario de la
  sucursal no se puede leer, el editor funciona como en M2.10 y lo dice.
- **Horario efectivo en el resumen:** `ScheduleSummary` pinta la semana efectiva y, si difiere de la declarada, añade la
  línea «Declarado: …» con el chip «Horas fuera de la sucursal»; un recurso sin franjas propias muestra la semana de la
  sucursal con «Sigue el horario de la sucursal» en vez de «Sin horario».
- **Errores:** solapes y franjas inválidas se marcan antes de enviar y bloquean el guardado; un 422 deja el editor en
  edición con sus mensajes.

## Back-office (`apps/backoffice`, M4.01a1)

- App aparte en `admin.<dominio>` (`http://admin.localhost:8080` en desarrollo), con su propio origen ([ADR-0050](../adr/0050-back-office-como-app-aparte-en-su-propio-subdominio.md)).
- Usa `@ceiba/ui`, `@ceiba/api-client` e `@ceiba/i18n`. Lo que comparta con el panel se mueve a `packages/`; no se copia ni se
  importa de `apps/panel`.
- El modo soporte **no** vive aquí: abre el panel en `/soporte` con un código de un solo uso, y el panel monta su `Workspace`
  en solo lectura.
- Pensada para la computadora. Sin presupuesto de 3G, pero `ci-bundle` mide su JS crítico: 189 KiB gzip medidos en M4.01a1, límite 210 KiB.
- Pantallas (M4.01a1): ingreso, código o código de respaldo, activación del 2FA y shell con los enlaces a `/sidekiq` y `/flipper`, que sirve Rails (son `<a href>`, no rutas del router). El paso del ingreso vive en el estado de la pantalla: recargar lo reinicia. La clave y los códigos de respaldo no se guardan ni en el navegador ni en la caché de consultas. Textos en el namespace `backoffice`.
- A `packages/` pasaron `createQueryClient` y `describeError` (`@ceiba/api-client`) e `initials` (`@ceiba/ui`); `CodeInput` es nuevo en `@ceiba/ui`.

### Organizaciones y modo soporte (M4.01a2)

El back-office añade *Organizaciones* (lista, alta guiada, detalle e historial de soporte); el alta, el detalle y el
historial se cargan aparte.

El **modo soporte** es una app hermana dentro del panel (`apps/panel/src/support/`), bajo `/soporte/<grant>`: router, caché de
consultas, token CSRF y cliente TS propios (con `X-Ceiba-Support-Grant`), para no compartir nada con una sesión normal del
mismo navegador. El código de un solo uso llega en el fragmento y `main.tsx` lo borra de la dirección antes de cargar nada.
Los componentes saben que están en soporte por `useSupportMode()`; cada pantalla vuelve a pedir sus datos (`staleTime: 0`)
para que una revocación se note al navegar. No viaja en el JS crítico.

`VITE_CEIBA_CONTACT` (correo o teléfono, en la compilación del panel) es el contacto que ve quien solo tiene una organización
suspendida; sin valor se muestra «Escriba a la persona de Ceiba que lleva su cuenta.».

El `vite.config.ts` del panel agrupa las dependencias de arranque en un solo chunk: compartidas con la app de soporte, se
partían en muchos chunks pequeños que comprimen peor.

### Invitaciones y usuarios (M4.01b)

`/invitacion/:token` es pública y se carga aparte; no redirige al login ante un 401. `/usuarios` aparece con
`platform.membership.read` y solo ofrece lo que quien mira puede hacer. El token se sustituye por `[token]` en lo que va a
Sentry y el panel usa `Referrer-Policy: strict-origin`. El texto del aviso de privacidad vive en un solo lugar
(`packages/i18n/src/locales/es-NI/invitation.ts`) y es **provisional**. El back-office pide el dueño en el alta y permite
reenviar o revocar su invitación.

## Booking (`apps/booking`)

- Ruta: `/c/:slug` (mismo origen, servida por el proxy).
- **Presupuesto:** JS crítico < 150 KB gzip, LCP < 2.5 s en 3G rápido emulado, imágenes lazy con variantes.
- Sin el design system completo: usa los tokens y unas pocas primitivas de `packages/ui`, con tree-shaking.
- Flujo: servicio(s) → profesional (o "cualquiera") → día y hora → datos (nombre y teléfono) → consentimiento → confirmación.
- Lee la configuración pública de la empresa (branding, servicios, `public_booking_enabled`) en una sola llamada cacheable.
- Envía `Idempotency-Key` generado al iniciar la confirmación (un doble tap no duplica la cita).
- CSP estricta ([11](11-security.md)).

## Lenguaje visual (F2 en adelante)

Decidido en [ADR-0032](../adr/0032-lenguaje-visual-marco-y-hoja.md), que reemplaza el layout de M0.12 a partir de F2, y enmendado por [ADR-0043](../adr/0043-rediseno-v2-del-panel.md) (rediseño v2, M2.05–M2.08):

- **Panel:** marco con tinte suave (`--sidebar-*`) y cada pantalla sobre una hoja blanca (`--background`). Sin cabecera superior: logo, selector de contexto, menú y usuario viven en el marco.
- **Barra lateral contraíble** a un riel de íconos, con la preferencia guardada por usuario en `localStorage`. Arranca contraída por debajo de 1280 px.
- **Panel contextual a la derecha, colapsable y no modal, que flota sobre la hoja** sin robarle ancho: "Próximas llegadas" y el detalle de la cita en la agenda, y el detalle rápido de lectura en los catálogos. La pantalla de Marca no usa panel: es un formulario por secciones con la vista previa de la reserva al lado (debajo cuando la hoja no da el ancho; en el celular, dentro de la pantalla completa de edición). Enmienda de [ADR-0043](../adr/0043-rediseno-v2-del-panel.md) al ítem 4 de ADR-0032.
- **Catálogos en modal central** con pasos (crear) o pestañas (editar) y un solo botón de guardar visible; la recepción los ve en lectura limpia, sin botones de crear ni ayudas de edición ([ADR-0043](../adr/0043-rediseno-v2-del-panel.md)).
- **Alto fijo:** el layout ocupa la ventana; el marco queda estático y cada pantalla desplaza solo su cuerpo (`AppLayout`, `PageFrame`/`PageBody`, desde M2.05).
- **Sucursal solo en el selector global** (sin selector «Sucursal de trabajo» por pantalla).
- **Estados de la cita** distinguibles por luminosidad, no solo por tono.
- **Reserva pública:** toda blanca con líneas finas, un paso por pantalla, avatar del profesional en el resumen y acción principal fija abajo.

## Branding por empresa

- `packages/branding` convierte la marca de la empresa en variables CSS (`--brand-primary`, `--brand-primary-foreground`, `--brand-accent`, …).
- **Contraste:** si el color primario no logra 4.5:1 con el texto, se calcula el texto en blanco o negro; si ninguno cumple, se usa el color por defecto de la plataforma.
- Fallback total: una empresa sin branding usa la paleta base.
- Tipografía: 3 fuentes curadas, sin tipografías custom.
- El panel aplica el branding de la empresa del contexto; booking, el de la empresa del slug. Ambos lo leen de `GET /api/public/v1/c/:slug/branding` (con `ETag`: siempre revalida, ver [07](07-api-contract.md#marca-de-la-empresa-m204)); las imágenes salen de `/api/storage/…` ([ADR-0039](../adr/0039-archivos-de-branding-y-rutas-de-activestorage.md)). La CSP del panel permite `blob:` en `img-src` para la vista previa local de un archivo elegido.

## Accesibilidad y UX

- Componentes de shadcn/ui (Radix) con teclado y ARIA.
- Formularios con errores asociados al campo y anunciados.
- Estados vacíos, de carga y de error diseñados, no improvisados.
- Interfaz en español nicaragüense (`es-NI`); formatos de fecha, hora y moneda vía `Intl`.
