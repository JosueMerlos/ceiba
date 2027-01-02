# 13 — Privacidad: Ley 787 (Nicaragua)

> Decisión: [ADR-0024](../adr/0024-mercado-nicaragua.md). Hitos: M3.01 (consentimientos), M4.05 (aviso, exportación, supresión).
> **Aviso:** este documento traduce obligaciones legales a diseño técnico y **no es asesoría legal**. Antes de los pilotos (F5), un abogado nicaragüense debe revisar el aviso de privacidad, el acuerdo con los negocios y la interpretación de los artículos citados. Las referencias a artículos provienen de fuentes secundarias y deben confirmarse con el texto oficial.

## Marco

- **Ley No. 787**, Ley de Protección de Datos Personales (2012).
- **Decreto No. 36-2012**, su reglamento (publicado en La Gaceta No. 200, 19 de octubre de 2012).

Puntos que el diseño debe soportar (según las fuentes revisadas):

| Obligación | Referencia (a confirmar) | Diseño |
| --- | --- | --- |
| Consentimiento del titular para tratar y entregar datos, salvo excepción legal | Ley 787, art. 6 | Consentimiento registrado por **finalidad** |
| Archivos de datos lícitos solo si se autorizan y registran, con consentimiento | Ley 787, art. 4 | Inventario de datos y finalidades; registro ante la autoridad si aplica (**a verificar con el abogado**) |
| Consentimiento tácito permitido salvo que la ley exija uno expreso; si es expreso, medio sencillo y gratuito | Reglamento, art. 5 | Checkbox explícito en la reserva para los recordatorios; sin costo |
| Demostrar que el titular autorizó el uso para una finalidad específica | Reglamento, art. 11 | Tabla `consents` con evidencia (fuente, fecha, versión del aviso, IP) |
| Revocación del consentimiento en cualquier momento | Reglamento, art. 12 | Revocar con 1 clic desde el mensaje o el enlace; respuesta "STOP" en WhatsApp |
| Derechos del titular (acceso, rectificación, supresión) | Ley 787 (derechos ARCO) | Exportación y anonimización por cliente (M4.05) |

## Roles: quién es responsable del dato

| Actor | Rol (propuesto, a validar legalmente) |
| --- | --- |
| La **empresa** cliente (la barbería, la clínica) | **Responsable** del tratamiento de los datos de *sus* clientes finales |
| La **plataforma** | **Encargado** del tratamiento: procesa por cuenta de la empresa según el contrato |
| La plataforma, para los datos de los **usuarios del staff** | Responsable |

Consecuencia: el **acuerdo de tratamiento de datos** con cada organización es un documento necesario antes del piloto (F5), no un detalle.

**Acceso del operador de plataforma (encargado) a los datos de un negocio** (M4.01a2, [ADR-0049](../adr/0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md)): solo con un grant just-in-time (motivo, 30 min, 1 h o 4 h), en solo lectura y con una sesión que solo alcanza a esa organización ([ADR-0050](../adr/0050-back-office-como-app-aparte-en-su-propio-subdominio.md)), con teléfono y correo de los clientes enmascarados por defecto. Cada lectura y cada dato revelado quedan en `platform_audit_events` y el historial de grants se conserva 12 meses: es lo que la empresa puede pedir que se le muestre.

## Diseño técnico

### Consentimientos (M3.01)

> Implementado en M3.01 ([ADR-0045](../adr/0045-pack-de-notificaciones-y-consentimientos.md), detalle técnico en [14](14-notifications.md)).

```
consents  (tabla tenant; FK compuesta (organization_id, company_id, customer_id) → el cliente es de esa empresa)
  id, organization_id, company_id, customer_id,
  purpose         -- 'appointment_reminders' (marketing u otras, si llegan, son finalidades separadas)
  channel         -- 'whatsapp' | 'email' (obligatorio: el consentimiento es por canal; "todos" = una fila por canal)
  granted_at, source           -- 'public_booking' | 'staff_entry' | 'import' | 'whatsapp_reply' | 'self_service'
  notice_version  -- versión del aviso de privacidad aceptado ("draft-1" hasta M4.05)
  evidence JSONB  -- solo actor_id, ip, user_agent, import_batch_id, declared_source, message_id
  revoked_at NULL, revoke_source NULL (las fuentes de arriba + 'self_service' + 'archive'), revoke_evidence JSONB NULL
  UNIQUE (organization_id, customer_id, purpose, channel) WHERE revoked_at IS NULL
```

- **Append-only lógico:** revocar llena `revoked_at`, `revoke_source` y `revoke_evidence` una sola vez (el Reglamento,
  art. 12, pide poder demostrar también la revocación); volver a otorgar crea una fila nueva. El historial es la evidencia.
  La evidencia nunca sale por la API, y la auditoría y el evento `platform.customer_consent_changed.v1` van solo por id.
- `Notifications.deliver` **consulta el consentimiento vigente** para (cliente, finalidad, canal) al pedir el envío y
  **otra vez** al enviarlo. Sin consentimiento, no se envía y la entrega queda `skipped_no_consent`.
- La confirmación de una reserva es la finalidad transaccional `appointment_confirmation`: se envía siempre, sin consultar
  el consentimiento, porque es parte del servicio que el cliente pidió
  ([ADR-0044](../adr/0044-reserva-publica-en-tres-pasos-y-confirmacion-siempre.md)). Queda en el registro de entregas
  como todo envío.
  - **Base legal:** la excepción del art. 6 de la Ley 787 para el tratamiento necesario para ejecutar el servicio que el
    titular solicitó.
  - **Estado: verificada por el abogado (2026-12-14).** La confirmación se envía sin consentimiento, como finalidad
    transaccional.
- Los recordatorios de cita son la finalidad `appointment_reminders`. El marketing, si llega a existir, es una finalidad
  **separada** que nunca se infiere de la otra.
- Cuando el staff registra en el panel que el cliente aceptó, la fila queda con `source = staff_entry` y el usuario en la
  evidencia (`actor_id`), y se audita.
- En la importación CSV, los clientes importados **no** tienen consentimiento salvo que el negocio declare tener la
  evidencia al confirmar el lote. En ese caso queda `source = import`, y la evidencia lleva `import_batch_id`, `actor_id` y
  `declared_source` (ver «Importación CSV» abajo).
  - Declararla exige `platform.customer.update` además del permiso de importar: es el mismo permiso que registrarlo en la
    ficha.
  - Un archivo **nunca vuelve a otorgar** un canal cuyo último consentimiento retiró alguien (el cliente o el staff): la
    fila se escribe igual y queda con el aviso `previously_withdrawn`, que el reporte del panel lista en «Filas con
    avisos». Un retiro por archivar no cuenta, porque no lo decidió el cliente. El historial es del cliente (la fila),
    no del teléfono: si un número reasignado se restaura y su dueño anterior había retirado un canal, la importación no
    lo otorga; el staff lo registra en la ficha con la nueva evidencia.
  - `declared_source` es **texto libre del archivo** (hasta 200 caracteres) y puede contener datos personales: se trata
    como PII y sigue la retención de la evidencia del consentimiento.
- **Archivar un cliente retira sus consentimientos vigentes** con `revoke_source = archive` y quien archivó en la
  evidencia. El teléfono de un archivado puede restaurarse para otra persona, que no debe heredarlos.
- **El consentimiento por correo es del cliente, no de la dirección:** se mantiene si el staff cambia el correo. Si se
  borra el correo, los envíos por ese canal quedan `skipped_no_address` (decisión del desarrollador, 2026-12-10).
- **Registro de entregas (`deliveries`):**
  - Guarda ids, plantilla, canal, finalidad, estado, proveedor y el código de error. Nunca guarda la dirección.
  - Los datos del mensaje (`payload`) van cifrados y solo viven mientras la entrega está `pending`: se borran al
    enviarla o al fallar (lo exige un CHECK), y una entrega omitida nunca los tuvo.
  - **Pendiente (M4.x):** política de retención del registro de entregas.
- **WhatsApp entrante (M3.03, [ADR-0046](../adr/0046-recordatorios-por-escaner-y-whatsapp-enrutado-por-huella.md)):**
  - `whatsapp_message_routes` (global) dice qué empresa escribió a qué destinatario, pero el teléfono solo queda como huella
    HMAC con clave, no reversible sin ella; se purga a los 60 días.
  - `whatsapp_inbound_events` (global) guarda el mensaje o estado de Meta (teléfono y texto) cifrado, solo hasta procesarlo:
    el proceso borra el contenido y la fila se purga a los 30 días.
  - Responder «BAJA» o «STOP» retira el consentimiento de WhatsApp con `source = whatsapp_reply` y el id del mensaje como
    evidencia; sin un mensaje citado, en cada empresa que le escribió a ese número en los últimos 60 días.

- **Mi cita (M3.04):** desde un enlace enviado al cliente (origen `message`), «Dejar de recibirlos» retira el
  consentimiento de ese canal con `revoke_source = self_service` y «Volver a activar» lo vuelve a otorgar con
  `source = self_service`. La evidencia es `actor_id` = el id del enlace (nunca el token), `ip` y `user_agent`. El canal
  de correo solo aparece si el cliente tiene correo; el teléfono se muestra enmascarado («+505 •••• 2210»). El enlace de la
  respuesta de la reserva no muestra ni cambia recordatorios.

### Aviso de privacidad (M4.05)

- Versionado (`privacy_notices(version, body, published_at)`); la versión aceptada se guarda en cada consentimiento.
- Visible en la página pública de reserva antes de confirmar y enlazado en cada mensaje.
- Plantilla base de la plataforma, personalizable con los datos del responsable (la empresa).

**Equipo en soporte (M4.01b, provisional):** el operador ve la lista de miembros e invitaciones con los correos
enmascarados y sin forma de revelarlos.

**Cuentas del panel (M4.01b):** al crear su cuenta desde una invitación, la persona acepta un aviso breve y
**provisional** (pendiente de revisión); la invitación guarda `privacy_notice_version` y `privacy_accepted_at`.

### Derechos del titular (M4.05)

| Derecho | Implementación |
| --- | --- |
| Acceso | Exportación JSON/CSV de los datos del cliente en una empresa (staff con permiso, por solicitud) |
| Rectificación | Edición desde el panel, auditada |
| Supresión | **Anonimización** del cliente: se borran nombre, teléfono, correo y notas; las citas quedan como "cliente eliminado" para conservar conteos e historial operativo |
| Revocación | Desde el enlace del mensaje, "STOP" en WhatsApp o el panel |

Cada solicitud queda registrada (`data_subject_requests`) con la fecha de recepción y la de resolución.

### Minimización

- Los datos mínimos del cliente para reservar son nombre y teléfono. El correo es opcional.
- **Sin datos de salud en `appointments`.** Las notas de la cita son operativas. Lo clínico vive solo en el módulo dental (F7), con cifrado, constancia de consentimiento y acceso restringido ([ADR-0057](../adr/0057-modulo-dental-limites-y-registro-clinico.md)).
- Los reportes consolidados de la organización muestran solo conteos.
- Los logs no contienen PII (`filter_parameters`, sin cuerpos de request).
- **Excepción acotada en las respuestas de la API:** solo los endpoints del recurso cliente devuelven teléfono, correo y notas, y únicamente a quien tiene `platform.customer.read`. Ningún otro endpoint, log, mensaje de error ni auditoría los incluye (la auditoría del cliente es por id). Ver [ADR-0033](../adr/0033-autorizacion-y-pii-de-clientes-y-servicios.md). El listado de la agenda añade solo el nombre del cliente, para quien tiene ese permiso y para el profesional en sus propias citas ([ADR-0041](../adr/0041-nombre-del-cliente-en-la-agenda.md)). La previsualización de una importación CSV devuelve las celdas del archivo solo mientras el lote no se confirma, a quien tiene `platform.customer.import` y `platform.customer.read` ([ADR-0042](../adr/0042-importacion-csv.md)). El teléfono y el correo del **profesional** (opcionales, cifrados) los lee solo quien tiene `appointments.professional.manage`, únicamente en el detalle de empresa del profesional; nunca en el listado, en el perfil visto desde la sucursal ni en la reserva pública ([ADR-0043](../adr/0043-rediseno-v2-del-panel.md), a partir de [M2.07](../milestones/F2-agenda-interna/M2.07-catalogos-en-modal.md)).

- **Uso diario del equipo:** para saber cuántas personas usan el panel se guarda persona y día, sin hora, IP ni ruta, y se borra al cerrar el día ([ADR-0053](../adr/0053-uso-diario-del-equipo-solo-en-conteos.md)).

### Menores de edad

- Un menor puede ser cliente sin teléfono propio, vinculado a su responsable (`customers.guardian_customer_id`), que otorga el consentimiento y recibe los avisos ([ADR-0058](../adr/0058-pacientes-sin-telefono-propio.md), M7.02). La validez legal la confirma el abogado antes de F5.

### Expediente clínico y supresión (pendiente, M4.05)

- La norma del MINSA pide conservar el expediente 5 años en activo y 5 más en pasivo desde la última atención, sin suprimir ninguna parte. La anonimización de un cliente **no puede aplicarse** mientras tenga un expediente en ese plazo; M4.05 define qué se responde al titular.
- Falta confirmar con el abogado: si la copia de la norma que se leyó (2013) sigue vigente, si basta el artículo 8.b de la Ley 787 o hace falta consentimiento expreso, y qué exige el MINSA a un expediente electrónico.

## Auditoría y datos personales

> Implementado en M0.11. Detalle técnico: [11](11-security.md#auditoría-append-only-m011).

- La auditoría es **append-only**: lo que entra no sale desde la aplicación, así que el cumplimiento se decide **antes de escribir**. La **PII auditable debe ir cifrada** (`encrypts`, y el diff la guarda como `[FILTERED]`) **o auditarse por id** (se registra que *este* registro cambió, no el valor personal). Un campo libre con datos personales en `before`/`after`/`metadata` no se enmascara solo.
- El derecho de supresión (anonimización del cliente) **no reescribe** la auditoría: por eso nunca debe contener el dato personal en claro.
- `auth_audit_events` guarda IP y user agent (datos personales) y un seudónimo HMAC del correo en login fallido. **Pendiente (M4.x):** política de retención (propuesta de 12 meses) y su procedimiento privilegiado de purga; ver [11](11-security.md#auditoría-append-only-m011).
- `idempotency_keys.response_body` es una respuesta de negocio: va cifrada. La clave **vence a las 24 h** y la purga diaria (03:37 UTC) la elimina, así que una fila puede conservarse hasta **~48 h** (24 h de vigencia más hasta 24 h hasta la siguiente purga).
- **Importación CSV** ([ADR-0042](../adr/0042-importacion-csv.md)): las celdas de cada fila (`import_rows.payload`) van cifradas y se borran al aplicar la fila y al terminar el lote. Un lote sin confirmar vence a las **24 h** y la purga horaria (minuto 23) lo marca `expired` y borra sus filas, así que una previsualización vive como mucho **~25 h**. El reporte conserva solo número de fila y códigos de error. Los clientes importados entran **sin consentimiento**, salvo que quien confirma el lote declare tener la evidencia: entonces
  el consentimiento de cada fila queda con `source = import` y en la evidencia el lote, quien lo declaró y la fuente que
  dice el archivo (M3.01, enmienda de ADR-0042).

**Soporte del equipo de Ceiba (M4.01a2):** teléfono y correo salen enmascarados; ver uno completo es una acción explícita
(«Mostrar») que pide solo ese campo y queda auditada (`support.pii_revealed`, con el nombre del campo, nunca el valor). Todo
acceso tiene motivo, plazo y registro. *Provisional, pendiente de decisión:* en soporte no se muestran las notas del cliente ni
el motivo de las ausencias del personal, y no se puede buscar por teléfono.

## Checklist antes de los pilotos

- [ ] Revisión legal del aviso de privacidad y del acuerdo de tratamiento de datos.
- [ ] Confirmar si se requiere inscripción o registro de archivos ante la autoridad competente.
- [x] Consentimiento por finalidad funcionando y bloqueando envíos (M3.01).
- [x] Verificar con el abogado la base legal de `appointment_confirmation` (ejecución del servicio pedido): verificada el 2026-12-14.
- [ ] Revocación con 1 clic y por "STOP" (M3.03).
- [ ] Exportación y anonimización de cliente (M4.05).
- [ ] Inventario de datos personales y finalidades publicado en `docs/`.
