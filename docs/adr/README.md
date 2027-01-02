# Registro de decisiones de arquitectura (ADR)

Cada decisión relevante tiene su ADR ([plantilla](../templates/adr.md)). Un ADR aceptado **no se edita** para cambiarlo: se crea otro que lo reemplaza y se marca el anterior como `reemplazada por ADR-xxxx`.

| # | Decisión | Estado |
| --- | --- | --- |
| [0001](0001-monolito-modular-packwerk.md) | Monolito modular con Packwerk y capas | aceptada |
| [0002](0002-postgresql-18.md) | PostgreSQL 18 como motor (frente a MySQL) | aceptada |
| [0003](0003-tenant-es-la-organizacion.md) | El tenant es la organización | aceptada |
| [0004](0004-jerarquia-organizacion-empresa-sucursal.md) | Jerarquía Organización → Empresa → Sucursal | aceptada |
| [0005](0005-rls-preparado-activado-en-piloto.md) | RLS preparado desde el día 0, activado antes de los pilotos | aceptada |
| [0006](0006-uuidv7-como-clave-primaria.md) | UUIDv7 como clave primaria | aceptada |
| [0007](0007-pundit-sobre-cancancan.md) | Pundit (no CanCanCan) | aceptada |
| [0008](0008-permisos-como-datos.md) | Permisos como datos, declarados por los módulos | aceptada |
| [0009](0009-sidekiq-con-outbox.md) | Sidekiq + Redis con outbox transaccional | aceptada |
| [0010](0010-modulos-por-empresa-y-manifiesto.md) | Módulos por empresa y descritos por un manifiesto | aceptada |
| [0011](0011-el-giro-no-es-un-modulo.md) | El giro no es un módulo | aceptada |
| [0012](0012-contrato-openapi-y-cliente-generado.md) | Contrato OpenAPI y cliente TS generado | aceptada |
| [0013](0013-monorepo-y-mismo-origen.md) | Monorepo y un solo origen | aceptada |
| [0014](0014-calendario-gratuito-con-adaptador.md) | Agenda con librería gratuita detrás de `AgendaView` | aceptada |
| [0015](0015-reserva-publica-app-separada.md) | Reserva pública como app React separada | aceptada |
| [0016](0016-credenciales-por-superficie.md) | Credenciales por superficie; sin JWT hasta la app móvil | aceptada |
| [0017](0017-sesiones-en-bd-sin-devise.md) | Sesiones en BD, autenticación propia sin Devise | aceptada |
| [0018](0018-integridad-de-agenda-en-bd.md) | Integridad de agenda en la BD y un único punto de entrada | aceptada |
| [0019](0019-reprogramar-crea-cita-nueva.md) | Reprogramar crea una cita nueva | aceptada |
| [0020](0020-persona-separada-de-profesional.md) | Persona separada del profesional | aceptada |
| [0021](0021-cliente-unico-por-empresa.md) | Cliente único por empresa, en `platform/customers` | aceptada (enmendada el 2027-01-02 por [ADR-0058](0058-pacientes-sin-telefono-propio.md)) |
| [0022](0022-auditoria-append-only-e-idempotencia.md) | Auditoría append-only e idempotencia | aceptada |
| [0023](0023-notificaciones-como-plataforma.md) | Notificaciones como capacidad de plataforma | aceptada |
| [0024](0024-mercado-nicaragua.md) | Mercado inicial: solo Nicaragua | aceptada |
| [0025](0025-branding-en-companies.md) | Branding en `companies` | aceptada |
| [0026](0026-facturacion-a-la-organizacion.md) | Facturación a la organización por sucursal activa | aceptada |
| [0027](0027-rate-limiting-en-dos-capas.md) | Rate limiting en dos capas | aceptada |
| [0028](0028-usuario-multi-organizacion.md) | Usuario en varias organizaciones | aceptada |
| [0029](0029-citas-multi-servicio.md) | Citas con varios servicios y precios congelados | aceptada |
| [0030](0030-nombre-del-producto-ceiba.md) | El producto se llama Ceiba | aceptada |
| [0031](0031-tokens-de-diseno-en-tres-capas.md) | Tokens de diseño en tres capas con los nombres semánticos de shadcn/ui | aceptada |
| [0032](0032-lenguaje-visual-marco-y-hoja.md) | Lenguaje visual: marco suave con hoja blanca en el panel, reserva toda blanca | aceptada |
| [0033](0033-autorizacion-y-pii-de-clientes-y-servicios.md) | Autorización desde la sucursal, PII del cliente en su propio recurso y overrides por cambio efectivo | aceptada |
| [0034](0034-horarios-ausencias-y-permisos-de-profesionales-y-recursos.md) | Horarios por defecto solo al activar, permisos de profesionales y recursos, ausencias con motivo libre y dueño explícito | aceptada |
| [0035](0035-motor-de-disponibilidad-caso-base.md) | Motor de disponibilidad: núcleo puro con cargador de consultas fijas, agenda única por persona, rejilla del reloj local y regla de DST | aceptada |
| [0036](0036-motor-de-disponibilidad-completo-y-superficie-publica.md) | Motor de disponibilidad completo (servicios, buffers, `:any`, recursos) y su superficie pública anónima | aceptada |
| [0037](0037-reserva-atomica.md) | Reserva atómica: `Book` como único creador, `tsrange`, candados por persona y por tipo de recurso | aceptada |
| [0038](0038-ciclo-de-vida-de-la-cita.md) | Ciclo de vida de la cita: `Transition` como único escritor del estado, cancelación con códigos y reprogramación con el precio original | aceptada |
| [0039](0039-archivos-de-branding-y-rutas-de-activestorage.md) | Archivos de branding: subida por el PATCH autenticado y solo el proxy GET de variantes bajo `/api/storage` | aceptada |
| [0040](0040-excepciones-de-pnpm-audit-con-fecha-de-revision.md) | Excepciones de `pnpm audit` por aviso, con motivo y fecha de revisión obligatorios | aceptada |
| [0041](0041-nombre-del-cliente-en-la-agenda.md) | El listado de la agenda incluye el nombre del cliente | aceptada |
| [0042](0042-importacion-csv.md) | Importación de clientes, servicios y profesionales desde CSV: previsualizar, confirmar y borrar el contenido | aceptada (enmendada el 2026-12-09: consentimiento declarado al confirmar) |
| [0043](0043-rediseno-v2-del-panel.md) | Rediseño v2 del panel: agenda en filas, catálogos en modal, paneles flotantes y componentes propios de fecha y hora | aceptada (enmendada el 2026-11-30: horas en filas en la vista del día; ampliada el 2026-12-01: nueva cita en modal; enmendada el 2026-12-01: horario efectivo visible; enmendada el 2026-12-15 por [ADR-0047](0047-panel-en-el-celular-estilos-de-marca-e-inicio-por-permiso.md): catálogos a pantalla completa en el celular) |
| [0044](0044-reserva-publica-en-tres-pasos-y-confirmacion-siempre.md) | Reserva pública en tres pasos, confirmación que siempre se envía y autogestión desde el enlace | aceptada (enmendada el 2026-12-15: la reserva en la computadora; el 2026-12-21: Mi cita en dos columnas) |
| [0045](0045-pack-de-notificaciones-y-consentimientos.md) | Pack de notificaciones: consentimiento por canal, entregas idempotentes y envío por el outbox | aceptada |
| [0046](0046-recordatorios-por-escaner-y-whatsapp-enrutado-por-huella.md) | Recordatorios por escáner con guarda al enviar, y webhook de WhatsApp enrutado por huella del teléfono | aceptada |
| [0047](0047-panel-en-el-celular-estilos-de-marca-e-inicio-por-permiso.md) | Panel en el celular a pantalla completa, estilos de marca sugeridos e inicio por permiso | aceptada |
| [0048](0048-mi-cita-en-dos-columnas-alta-de-sucursal-en-modal-y-archivado-seguro.md) | Mi cita en dos columnas, alta de sucursal en modal y archivado seguro de profesionales y recursos | aceptada |
| [0049](0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md) | Back-office de plataforma dentro del panel, soporte de solo lectura sin bypass de RLS, invitaciones y un solo dueño | aceptada (enmendada el 2026-12-23 por [ADR-0050](0050-back-office-como-app-aparte-en-su-propio-subdominio.md): app aparte) |
| [0050](0050-back-office-como-app-aparte-en-su-propio-subdominio.md) | El back-office es una app aparte en `admin.<dominio>`, y el soporte entra al panel con un código de un solo uso | aceptada |
| [0051](0051-claves-de-api-por-declaracion-expresa-y-sin-datos-de-clientes.md) | Claves de API: rutas por declaración expresa, respuestas sin datos de clientes y una sola consulta sin tenant | aceptada |
| [0052](0052-lecturas-entre-organizaciones-con-funciones-security-definer.md) | Lecturas entre organizaciones con funciones `SECURITY DEFINER` y RLS sin `FORCE`, sin rol con bypass | aceptada |
| [0053](0053-uso-diario-del-equipo-solo-en-conteos.md) | El uso diario del equipo: marca del día y, al cerrarlo, solo el número | aceptada |
| [0054](0054-ficha-de-catalogo-en-modal-y-ausencias-por-dia-completo.md) | La ficha de catálogo es un modal centrado, y las ausencias se registran por día completo o dentro del horario | aceptada |
| [0056](0056-el-modulo-dental-se-adelanta-a-los-pilotos.md) | El módulo dental se construye antes de los pilotos, y F4 cierra con lo terminado | aceptada |
| [0057](0057-modulo-dental-limites-y-registro-clinico.md) | Módulo dental: un solo pack, la agenda se lee por un puerto de plataforma y el registro clínico no se borra | aceptada, con puntos por confirmar |
| [0058](0058-pacientes-sin-telefono-propio.md) | Un cliente puede no tener teléfono propio si tiene un responsable | aceptada, con un punto por confirmar |

El 0055 está reservado para la privacidad del cliente: se aprobó el 2026-12-28 y llega con M4.05.
