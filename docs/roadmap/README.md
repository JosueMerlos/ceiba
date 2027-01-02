# Hoja de ruta

> Fuente única del **estado** del proyecto. Cada hito tiene su archivo en [`../milestones/`](../milestones/) con objetivo, contexto, alcance, criterios de aceptación y definición de terminado ([plantilla](../templates/milestone.md)).
> Ritmo de referencia: **8–15 h/semana** → un hito ≈ una semana. Ningún hito supera 15 h; si crece, se divide.

## Reglas de trabajo

1. **Un solo hito `en curso` a la vez.** Terminar antes de empezar. Lo que se descubra fuera del alcance se anota como hito o deuda; no se mete al hito actual.
2. **Una fase no empieza hasta que la anterior cumple su DoD**, salvo los hitos marcados como _adelantables_.
3. **TDD estricto:** cada criterio de aceptación nace como un test que falla.
4. **Toda decisión nueva genera un ADR** en [`../adr/`](../adr/); toda desviación del diseño actualiza [`../architecture/`](../architecture/).
5. Al cerrar un hito: marcarlo ✅ `terminado` aquí y en su archivo, y completar sus "Notas de cierre", **en el mismo PR del hito** y en cuanto esté completo en local (criterios de aceptación probados y `make ci` en verde), antes de mergear: el merge publica el cierre. Con `main` protegida, hacerlo después del merge exigiría otro PR solo para el estado.

## Resumen por fase

| Fase | Propósito | Hitos | Horas est. | Semanas aprox. | Resultado al cerrar |
| --- | --- | --- | --- | --- | --- |
| **F0 — Cimientos** | Plataforma multi-tenant y modular sin funcionalidad de negocio | 13 | ~143 | 12–14 | _Walking skeleton_: login, contexto org/empresa/sucursal, módulos activables, eventos, auditoría, API tipada y panel vacío pero real |
| **F1 — Citas: dominio** | Modelo de citas y motor de disponibilidad, solo backend | 6 | ~77 | 7 | Se puede reservar, reprogramar y cancelar vía API sin dobles reservas |
| **F2 — Agenda interna** | El staff opera su agenda desde el panel | 12 | ~154 | 12–13 | Piloto interno con datos de prueba; panel rediseñado tras probarlo con datos reales ([ADR-0043](../adr/0043-rediseno-v2-del-panel.md)) |
| **F3 — Reserva pública** | Clientes reservan solos y reciben recordatorios; se paga la deuda de F2 y el panel se usa desde el celular | 8 | ~97 | 6 | Enlace `/c/:slug` compartible por WhatsApp/Instagram + recordatorios |
| **F4 — Pre-piloto** (cerrada) | Endurecer la plataforma, dar de alta organizaciones y pulir la UI | 10 | ~129 | 8 | Back-office, seguridad completa, RLS activo y métricas de los pilotos |
| **F7 — Módulo dental** (la siguiente) | Odontograma y plan de tratamiento conectados a la agenda | 9 | ~118 | 8 | Una clínica registra, presupuesta y agenda un plan completo |
| F5 — Pilotos | Privacidad y producción (M4.05, M4.04); después, 2–3 negocios en Nicaragua, 3 meses | 2 | ~27 + operativo | 2 + 12 | Uso diario medido, feedback priorizado |
| F6 — Producto vendible | Planes, entitlements y cobro | — | por definir | — | Primer cliente pagando |

**Orden de trabajo: F4 (cerrada) → F7 → F5 → F6.** El número identifica la fase, no el orden ([ADR-0056](../adr/0056-el-modulo-dental-se-adelanta-a-los-pilotos.md)).

**Total F0–F4, con M4.04 y M4.05: ~630 h, unos 10 meses al ritmo indicado.** Es una cifra honesta, no pesimista. F0 parece "lento" porque es donde se paga la extensibilidad; cada módulo futuro se apoya en ella sin rehacerla.

> F5 (la parte operativa) y F6 se detallan después de F7. Planificarlos hoy sería planificar sobre suposiciones que los pilotos van a corregir.

## Estado de los hitos

Leyenda: ⬜ pendiente · 🟦 en curso · 🟥 bloqueado · ✅ terminado

### F0 — Cimientos de plataforma

| Hito | Título | h | Depende de | Estado |
| --- | --- | --- | --- | --- |
| [M0.01](../milestones/F0-cimientos/M0.01-monorepo-y-entorno-docker.md) | Monorepo y entorno Docker | 10 | — | ✅ |
| [M0.02](../milestones/F0-cimientos/M0.02-ci-base.md) | CI base | 6 | [M0.01](../milestones/F0-cimientos/M0.01-monorepo-y-entorno-docker.md) | ✅ |
| [M0.03](../milestones/F0-cimientos/M0.03-packwerk-capas-y-generador.md) | Packwerk, capas y generador de packs | 8 | [M0.01](../milestones/F0-cimientos/M0.01-monorepo-y-entorno-docker.md) | ✅ |
| [M0.04](../milestones/F0-cimientos/M0.04-convenciones-de-base-de-datos.md) | Convenciones de base de datos (UUIDv7, tablas tenant, FKs compuestas) | 10 | [M0.03](../milestones/F0-cimientos/M0.03-packwerk-capas-y-generador.md) | ✅ |
| [M0.05](../milestones/F0-cimientos/M0.05-tenancy-base.md) | Tenancy base | 12 | [M0.04](../milestones/F0-cimientos/M0.04-convenciones-de-base-de-datos.md) | ✅ |
| [M0.06](../milestones/F0-cimientos/M0.06-contrato-api.md) | Contrato API (OpenAPI, errores, paginación, cliente TS) | 12 | [M0.05](../milestones/F0-cimientos/M0.05-tenancy-base.md) | ✅ |
| [M0.07](../milestones/F0-cimientos/M0.07-identidad-y-sesiones.md) | Identidad y sesiones | 14 | [M0.06](../milestones/F0-cimientos/M0.06-contrato-api.md) | ✅ |
| [M0.08](../milestones/F0-cimientos/M0.08-control-de-acceso.md) | Control de acceso (permisos como datos, principal, Pundit) | 14 | [M0.07](../milestones/F0-cimientos/M0.07-identidad-y-sesiones.md) | ✅ |
| [M0.09](../milestones/F0-cimientos/M0.09-sistema-de-modulos.md) | Sistema de módulos (manifiesto, activación, `/me`) | 12 | [M0.08](../milestones/F0-cimientos/M0.08-control-de-acceso.md) | ✅ |
| [M0.10](../milestones/F0-cimientos/M0.10-eventos-y-outbox.md) | Eventos de dominio y outbox | 12 | [M0.05](../milestones/F0-cimientos/M0.05-tenancy-base.md) | ✅ |
| [M0.11](../milestones/F0-cimientos/M0.11-auditoria-e-idempotencia.md) | Auditoría append-only e idempotencia | 8 | [M0.07](../milestones/F0-cimientos/M0.07-identidad-y-sesiones.md) | ✅ |
| [M0.12](../milestones/F0-cimientos/M0.12-frontend-shell.md) | Frontend shell (panel + paquetes compartidos) | 15 | M0.06, M0.09 | ✅ |
| [M0.13](../milestones/F0-cimientos/M0.13-observabilidad-y-seguridad-base.md) | Observabilidad y seguridad base | 10 | [M0.07](../milestones/F0-cimientos/M0.07-identidad-y-sesiones.md) | ✅ |

_Paralelo, no técnico:_ abrir la cuenta de Meta Business y solicitar la aprobación de las plantillas de WhatsApp durante F0, porque la aprobación tarda semanas.

### F1 — Módulo de citas: dominio y motor

| Hito | Título | h | Depende de | Estado |
| --- | --- | --- | --- | --- |
| [M1.01](../milestones/F1-citas-dominio/M1.01-clientes-y-servicios.md) | Clientes (pack `customers`) y catálogo de servicios | 12 | M0.09, M0.11 | ✅ |
| [M1.02](../milestones/F1-citas-dominio/M1.02-profesionales-recursos-y-horarios.md) | Profesionales, recursos, asignaciones y horarios | 14 | [M1.01](../milestones/F1-citas-dominio/M1.01-clientes-y-servicios.md) | ✅ |
| [M1.03](../milestones/F1-citas-dominio/M1.03-disponibilidad-caso-base.md) | Motor de disponibilidad: caso base | 13 | [M1.02](../milestones/F1-citas-dominio/M1.02-profesionales-recursos-y-horarios.md) | ✅ |
| [M1.04](../milestones/F1-citas-dominio/M1.04-disponibilidad-completa.md) | Motor de disponibilidad: multi-servicio, buffers, `:any`, recursos | 14 | [M1.03](../milestones/F1-citas-dominio/M1.03-disponibilidad-caso-base.md) | ✅ |
| [M1.05](../milestones/F1-citas-dominio/M1.05-reserva-atomica.md) | Reserva atómica (`Appointments::Book`, exclusion constraints, 409) | 12 | M1.04, M0.10 | ✅ |
| [M1.06](../milestones/F1-citas-dominio/M1.06-ciclo-de-vida-de-la-cita.md) | Ciclo de vida de la cita (estados, reprogramar, cancelar) | 12 | [M1.05](../milestones/F1-citas-dominio/M1.05-reserva-atomica.md) | ✅ |

### F2 — Agenda interna

| Hito | Título | h | Depende de | Estado |
| --- | --- | --- | --- | --- |
| [M2.01](../milestones/F2-agenda-interna/M2.01-panel-de-catalogos.md) | Panel de catálogos (servicios, profesionales, horarios) | 13 | M1.02, M0.12 | ✅ |
| [M2.02](../milestones/F2-agenda-interna/M2.02-agenda-del-staff.md) | Agenda del staff (`AgendaView` con adaptador gratuito) | 15 | M1.06, M2.01 | ✅ |
| [M2.03](../milestones/F2-agenda-interna/M2.03-clientes-e-importacion-csv.md) | Clientes en el panel e importación CSV | 12 | [M2.01](../milestones/F2-agenda-interna/M2.01-panel-de-catalogos.md) | ✅ |
| [M2.04](../milestones/F2-agenda-interna/M2.04-branding-por-empresa.md) | Branding por empresa | 12 | M0.09, M0.12 | ✅ |
| [M2.05](../milestones/F2-agenda-interna/M2.05-base-de-componentes.md) | Base de componentes del rediseño (modal, panel flotante, alto fijo, fecha y hora) | 13 | [M2.04](../milestones/F2-agenda-interna/M2.04-branding-por-empresa.md) | ✅ |
| [M2.06](../milestones/F2-agenda-interna/M2.06-agenda-en-filas.md) | Agenda en filas (`ResourceTimeline`, vista Semana, lista en celular) | 14 | [M2.05](../milestones/F2-agenda-interna/M2.05-base-de-componentes.md) | ✅ |
| [M2.07](../milestones/F2-agenda-interna/M2.07-catalogos-en-modal.md) | Catálogos en modal, selector de sucursal único y contacto del profesional | 14 | [M2.05](../milestones/F2-agenda-interna/M2.05-base-de-componentes.md) | ✅ |
| [M2.08](../milestones/F2-agenda-interna/M2.08-horarios-ficha-de-cliente-y-variacion-por-sucursal.md) | Horarios en bloques, ficha de cliente y variación por sucursal | 14 | M2.06, M2.07 | ✅ |
| [M2.09](../milestones/F2-agenda-interna/M2.09-agenda-con-horas-en-filas.md) | Agenda del día con horas en filas y fidelidad al diseño (panel flotante compacto, detalle de cita, llegadas, encabezado) | 12 | [M2.06](../milestones/F2-agenda-interna/M2.06-agenda-en-filas.md) | ✅ |
| [M2.10](../milestones/F2-agenda-interna/M2.10-fidelidad-catalogos-horarios-y-ficha.md) | Fidelidad al diseño en catálogos, horarios y ficha | 14 | M2.08, M2.09 | ✅ |
| [M2.11](../milestones/F2-agenda-interna/M2.11-nueva-cita-en-modal.md) | Nueva cita en modal central sin pasos, con resumen en vivo y versión de celular | 12 | M2.09 (se integra después de M2.10) | ✅ |
| [M2.12](../milestones/F2-agenda-interna/M2.12-horario-efectivo-visible.md) | Horario efectivo visible: horas del editor dentro de la sucursal, avisos, bandas no clicables y sin fechas pasadas al reprogramar (cierre de F2) | 11 | M2.10, M2.11 | ✅ |

### F3 — Reserva pública y notificaciones

| Hito | Título | h | Depende de | Estado |
| --- | --- | --- | --- | --- |
| [M3.01](../milestones/F3-reserva-publica/M3.01-notificaciones-y-consentimiento.md) | Pack `notifications` y consentimientos (Ley 787) | 14 | M0.10, M1.01 | ✅ |
| [M3.02](../milestones/F3-reserva-publica/M3.02-reserva-publica.md) | Reserva pública `/c/:slug` (`apps/booking`) | 15 | M1.05, M2.04, M0.13 | ✅ |
| [M3.03](../milestones/F3-reserva-publica/M3.03-recordatorios-correo-y-whatsapp.md) | Recordatorios por correo y WhatsApp | 15 | M3.01, M1.06 | ✅ |
| [M3.04](../milestones/F3-reserva-publica/M3.04-autogestion-del-cliente.md) | Autogestión del cliente (cancelar/reprogramar con enlace firmado) | 10 | M3.02, M3.03 | ✅ |
| [M3.05](../milestones/F3-reserva-publica/M3.05-deuda-de-f2.md) | Deuda de F2: horario validado en el servidor, agenda del profesional y pendientes de la nueva cita | 14 | M2.11, M2.12 | ✅ |
| [M3.06](../milestones/F3-reserva-publica/M3.06-reserva-en-la-computadora.md) | Reserva pública en la computadora: «Su cita» fija al costado | 8 | M3.02 | ✅ |
| [M3.07](../milestones/F3-reserva-publica/M3.07-catalogos-y-sucursales-en-el-celular.md) | Catálogos y sucursales en el celular: detalle y edición a pantalla completa | 16 | M2.10, M3.05 | ✅ |
| [M3.08](../milestones/F3-reserva-publica/M3.08-estilos-de-marca-sugeridos.md) | Marca: tres estilos sugeridos y «Personalizado» | 5 | M2.04 | ✅ |

### F4 — Preparación de pilotos

| Hito | Título | h | Depende de | Estado |
| --- | --- | --- | --- | --- |
| [M4.01a1](../milestones/F4-preparacion-pilotos/M4.01a1-app-de-backoffice-staff-y-2fa.md) | App de back-office en `admin.<dominio>`: operador de plataforma con 2FA | 15 | [M0.08](../milestones/F0-cimientos/M0.08-control-de-acceso.md), [M0.13](../milestones/F0-cimientos/M0.13-observabilidad-y-seguridad-base.md) | ✅ |
| [M4.01a2](../milestones/F4-preparacion-pilotos/M4.01a2-organizaciones-soporte-y-auditoria.md) | Organizaciones, soporte de solo lectura y su auditoría | 16 | [M4.01a1](../milestones/F4-preparacion-pilotos/M4.01a1-app-de-backoffice-staff-y-2fa.md), [M3.01](../milestones/F3-reserva-publica/M3.01-notificaciones-y-consentimiento.md) | ✅ |
| [M4.01b](../milestones/F4-preparacion-pilotos/M4.01b-invitaciones-usuarios-y-propiedad.md) | Invitaciones, usuarios y roles, y un solo dueño | 18 | [M4.01a2](../milestones/F4-preparacion-pilotos/M4.01a2-organizaciones-soporte-y-auditoria.md) | ✅ |
| [M4.02](../milestones/F4-preparacion-pilotos/M4.02-seguridad-completa.md) | Seguridad completa (2FA exigido en el panel, lockout, HIBP, límites) y fidelidad al lienzo de M4.01 | 16 | [M0.13](../milestones/F0-cimientos/M0.13-observabilidad-y-seguridad-base.md), [M4.01a1](../milestones/F4-preparacion-pilotos/M4.01a1-app-de-backoffice-staff-y-2fa.md), [M4.01b](../milestones/F4-preparacion-pilotos/M4.01b-invitaciones-usuarios-y-propiedad.md) | ✅ |
| [M4.02b](../milestones/F4-preparacion-pilotos/M4.02b-claves-de-api.md) | Claves de API: crear, rotar y revocar, con scopes de Citas | 8 | [M4.02](../milestones/F4-preparacion-pilotos/M4.02-seguridad-completa.md) | ✅ |
| [M4.03](../milestones/F4-preparacion-pilotos/M4.03-activacion-rls.md) | Activación de RLS y pruebas de bypass | 10 | [M3.04](../milestones/F3-reserva-publica/M3.04-autogestion-del-cliente.md) | ✅ |
| [M4.06](../milestones/F4-preparacion-pilotos/M4.06-metricas-de-producto.md) | Resumen del negocio en el panel | 9 | [M1.06](../milestones/F1-citas-dominio/M1.06-ciclo-de-vida-de-la-cita.md) | ✅ |
| [M4.06b](../milestones/F4-preparacion-pilotos/M4.06b-metricas-de-pilotos.md) | Métricas de los pilotos en el back-office | 8 | [M4.06](../milestones/F4-preparacion-pilotos/M4.06-metricas-de-producto.md), [M4.03](../milestones/F4-preparacion-pilotos/M4.03-activacion-rls.md) | ✅ |
| [M4.07](../milestones/F4-preparacion-pilotos/M4.07-mejoras-de-ui.md) | Mejoras de UI: Mi cita en la computadora, alta de sucursal en modal y archivado seguro | 17 | [M3.06](../milestones/F3-reserva-publica/M3.06-reserva-en-la-computadora.md), [M3.07](../milestones/F3-reserva-publica/M3.07-catalogos-y-sucursales-en-el-celular.md) | ✅ |
| [M4.08](../milestones/F4-preparacion-pilotos/M4.08-ajustes-de-catalogo-y-ausencias.md) | Ficha de catálogo en modal, formulario de servicio alineado y ausencias de día completo | 12 | [M4.07](../milestones/F4-preparacion-pilotos/M4.07-mejoras-de-ui.md) | ✅ |

### F7 — Módulo dental

> Se adelanta a los pilotos ([ADR-0056](../adr/0056-el-modulo-dental-se-adelanta-a-los-pilotos.md)). Diseño: [ADR-0057](../adr/0057-modulo-dental-limites-y-registro-clinico.md), [ADR-0058](../adr/0058-pacientes-sin-telefono-propio.md) y [dominio dental](../domain/dental.md).

| Hito | Título | h | Depende de | Estado |
| --- | --- | --- | --- | --- |
| [M7.01](../milestones/F7-clinica-dental/M7.01-base-del-modulo-dental.md) | Base del módulo dental: activación, lectura de la agenda y puntos de extensión | 12 | M0.09 | ⬜ |
| [M7.02](../milestones/F7-clinica-dental/M7.02-dependientes-y-responsable.md) | Clientes sin teléfono propio: dependientes y su responsable | 12 | M1.01, M3.03 | ⬜ |
| [M7.02b](../milestones/F7-clinica-dental/M7.02b-ficha-del-paciente-y-alertas.md) | Ficha del paciente: antecedentes, alertas y acceso clínico | 14 | M7.01, M7.02 | ⬜ |
| [M7.03](../milestones/F7-clinica-dental/M7.03-servicios-se-aplica-a.md) | Servicios dentales: «Se aplica a» y catálogo sugerido | 11 | M7.01 | ⬜ |
| [M7.04](../milestones/F7-clinica-dental/M7.04-odontograma-registro-clinico.md) | Odontograma: registro clínico (API y datos) | 15 | M7.02b, M7.03 | ⬜ |
| [M7.05](../milestones/F7-clinica-dental/M7.05-odontograma-pantalla.md) | Odontograma: pantalla | 15 | M7.04 | ⬜ |
| [M7.06](../milestones/F7-clinica-dental/M7.06-plan-de-tratamiento.md) | Plan de tratamiento. **Primera demostración completa** | 15 | M7.05 | ⬜ |
| [M7.07](../milestones/F7-clinica-dental/M7.07-citas-y-notas-clinicas.md) | Citas y notas clínicas | 15 | M7.06 | ⬜ |
| [M7.08](../milestones/F7-clinica-dental/M7.08-presupuesto-imprimible.md) | Presupuesto imprimible | 9 | M7.06 | ⬜ |

M7.02 no depende de M7.01: pueden hacerse en paralelo. Ninguna interfaz se programa sin que el desarrollador apruebe antes sus diseños en el lienzo.

### F5 — Preparación de los pilotos

> Vienen de F4 y conservan su clave y su archivo. Se hacen después de F7.

| Hito | Título | h | Depende de | Estado |
| --- | --- | --- | --- | --- |
| [M4.05](../milestones/F4-preparacion-pilotos/M4.05-privacidad-ley-787.md) | Privacidad Ley 787 (aviso, exportación, borrado), revisado con los datos clínicos | 12 | [M3.01](../milestones/F3-reserva-publica/M3.01-notificaciones-y-consentimiento.md), [M7.07](../milestones/F7-clinica-dental/M7.07-citas-y-notas-clinicas.md) | ⬜ |
| [M4.04](../milestones/F4-preparacion-pilotos/M4.04-produccion-y-staging.md) | Producción y staging (Kamal, WAL-G/PITR, simulacro) | 15 | [M0.13](../milestones/F0-cimientos/M0.13-observabilidad-y-seguridad-base.md) | ⬜ |

## Grafo de dependencias

```mermaid
flowchart LR
  subgraph F0[F0 Cimientos]
    M001[M0.01 Monorepo] --> M002[M0.02 CI]
    M001 --> M003[M0.03 Packwerk]
    M003 --> M004[M0.04 Conv. BD]
    M004 --> M005[M0.05 Tenancy]
    M005 --> M006[M0.06 Contrato API]
    M006 --> M007[M0.07 Identidad]
    M007 --> M008[M0.08 Acceso]
    M008 --> M009[M0.09 Módulos]
    M005 --> M010[M0.10 Eventos]
    M007 --> M011[M0.11 Auditoría]
    M006 --> M012[M0.12 Front shell]
    M009 --> M012
    M007 --> M013[M0.13 Observab.]
  end

  subgraph F1[F1 Citas: dominio]
    M101[M1.01 Clientes+Servicios] --> M102[M1.02 Profesionales]
    M102 --> M103[M1.03 Disponib. base]
    M103 --> M104[M1.04 Disponib. completa]
    M104 --> M105[M1.05 Reserva atómica]
    M105 --> M106[M1.06 Ciclo de vida]
  end
  M009 --> M101
  M011 --> M101
  M010 --> M105

  subgraph F2[F2 Agenda interna]
    M201[M2.01 Panel catálogos] --> M202[M2.02 Agenda]
    M201 --> M203[M2.03 Clientes+CSV]
    M204[M2.04 Branding] --> M205[M2.05 Componentes]
    M205 --> M206[M2.06 Agenda en filas]
    M205 --> M207[M2.07 Catálogos en modal]
    M206 --> M208[M2.08 Horarios+ficha]
    M207 --> M208
    M206 --> M209[M2.09 Horas en filas+fidelidad]
    M208 --> M210[M2.10 Fidelidad catálogos+ficha]
    M209 --> M210
    M209 --> M211[M2.11 Nueva cita en modal]
    M210 -.-> M211
    M210 --> M212[M2.12 Horario efectivo visible]
    M211 --> M212
  end
  M102 --> M201
  M012 --> M201
  M106 --> M202
  M009 --> M204
  M012 --> M204

  subgraph F3[F3 Reserva pública]
    M301[M3.01 Notificaciones] --> M303[M3.03 Recordatorios]
    M302[M3.02 Booking /c/:slug] --> M304[M3.04 Autogestión]
    M303 --> M304
    M305[M3.05 Deuda de F2]
    M302 --> M306[M3.06 Reserva en la computadora]
    M305 --> M307[M3.07 Panel en el celular]
    M308[M3.08 Estilos de marca]
  end
  M010 --> M301
  M101 --> M301
  M105 --> M302
  M204 --> M302
  M013 --> M302
  M106 --> M303
  M212 -. fase .-> M301
  M212 -. fase .-> M302
  M212 --> M305

  subgraph F4[F4 Pre-piloto]
    M401a1[M4.01a1 App de back-office]
    M401a2[M4.01a2 Organizaciones y soporte]
    M401b[M4.01b Invitaciones y usuarios]
    M402[M4.02 Seguridad]
    M402b[M4.02b Claves de API]
    M403[M4.03 RLS]
    M406[M4.06 Resumen]
    M406b[M4.06b Métricas de pilotos]
    M407[M4.07 Mejoras de UI]
    M408[M4.08 Fichas y ausencias]
  end
  M008 --> M401a1
  M013 --> M401a1
  M401a1 --> M401a2
  M301 --> M401a2
  M401a2 --> M401b
  M013 --> M402
  M401a1 --> M402
  M401b --> M402
  M402 --> M402b
  M304 --> M403
  M013 --> M404
  M301 --> M405
  M106 --> M406
  M406 --> M406b
  M403 --> M406b
  M306 --> M407
  M307 --> M407
  M407 --> M408

  subgraph F7[F7 Módulo dental]
    M701[M7.01 Base del módulo] --> M702b[M7.02b Ficha del paciente]
    M702[M7.02 Dependientes] --> M702b
    M701 --> M703[M7.03 Se aplica a]
    M702b --> M704[M7.04 Odontograma: datos]
    M703 --> M704
    M704 --> M705[M7.05 Odontograma: pantalla]
    M705 --> M706[M7.06 Plan de tratamiento]
    M706 --> M707[M7.07 Citas y notas]
    M706 --> M708[M7.08 Presupuesto]
  end
  M009 --> M701
  M101 --> M702
  M303 --> M702

  subgraph F5[F5 Preparación de pilotos]
    M405[M4.05 Ley 787]
    M404[M4.04 Producción]
  end
  M707 --> M405
```

## Objetivos de F5–F7

- **F5 — Pilotos.** Empieza con M4.05 y M4.04. Después, 2–3 negocios en Nicaragua (al menos un salón o barbería y una clínica dental pequeña), 3 meses gratis a cambio de acuerdo de datos y uso diario. Medir el % de no-show antes y después, el % de reservas públicas frente a las del staff y el tiempo para crear una cita. Revisión semanal del feedback.
- **F6 — Producto vendible.** Planes y `plan_entitlements`, facturación a la organización por sucursal activa y prorrateo al alta. **Investigación previa obligatoria:** qué pasarelas de pago están disponibles para comercios en Nicaragua; si no hay una viable, empezar con cobro manual (transferencia) registrado en el sistema.
- **F7 — Módulo dental.** Se hace antes que F5 y F6. Criterio de éxito arquitectónico: se construye siguiendo [`playbooks/add-a-module.md`](../playbooks/add-a-module.md), se entera de los cambios de la agenda **por eventos** y la lee **solo** por el puerto `platform/scheduling`. Después, según lo que pidan las clínicas: abonos, radiografías, periodontograma, recetas y ortodoncia.
