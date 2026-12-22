# ADR-0048: Mi cita en dos columnas, alta de sucursal en modal y archivado seguro de profesionales y recursos

| Campo | Valor |
| --- | --- |
| Estado | aceptada (enmienda la decisión 13 de [ADR-0044](0044-reserva-publica-en-tres-pasos-y-confirmacion-siempre.md) en lo que toca a Mi cita) |
| Fecha | 2026-12-21 |
| Origen | Capturas del desarrollador y propuestas en el lienzo ([página «Mejoras de UI: Mi cita, sucursal y archivados»](https://claude.ai/artifact/WtdEAxnNRBqKiYPFLY2P4N#artboard-P4-MiCita)); el desarrollador aprobó los diseños y resolvió las decisiones el 2026-12-21 |

## Contexto

- **Mi cita en la computadora.** La decisión 13 de ADR-0044 dejó Mi cita en una sola columna centrada de hasta 760 px.
  En una pantalla ancha quedan dos franjas vacías, los botones ocupan todo el ancho de la columna y los recordatorios
  se apilan al final. La reserva, en cambio, ya usa el contenido a la izquierda y la tarjeta «Su cita» a la derecha.
- **Nueva sucursal.** En la computadora se crea en la tarjeta flotante de la derecha y solo pide los datos; el horario se
  arma después en otra página. Las demás altas de catálogo (servicio, profesional, recurso) usan el modal centrado de
  [ADR-0043](0043-rediseno-v2-del-panel.md). En el celular, [ADR-0047](0047-panel-en-el-celular-estilos-de-marca-e-inicio-por-permiso.md)
  ya hace el alta en dos pasos: los datos crean la sucursal y el horario la sigue.
- **Archivados.** Servicios filtra por Activos, Pausados y Archivados y permite restaurar. Profesionales y recursos solo
  listan los no archivados y no tienen forma de restaurar: lo archivado desaparece del panel.
- **Archivar sin confirmar.** En los tres catálogos, «Archivar» actúa al primer clic. Además, archivar un profesional o un
  recurso no mira sus citas: las que ya tiene agendadas se quedan con alguien que el negocio ya no ve en su catálogo.
- **Pausar ya existe.** Un profesional o recurso pausado (`active: false`) no se ofrece para citas nuevas, ni en la
  reserva en línea ni en el panel, y sus citas actuales siguen en pie.

## Decisión

1. **Mi cita, desde 1024 px, en dos columnas** como la reserva, en un contenedor de hasta 1160 px:
   - **Izquierda:** el estado, la fecha en grande y la hora; el detalle en cuatro bloques (servicios, con quién, dónde con
     la dirección y «Cómo llegar», total); los recordatorios lado a lado.
   - **Derecha, fija al desplazar:** la tarjeta «Qué puede hacer», con la hora límite, «Cambiar día u hora», «Cancelar la
     cita» y el contacto con la sucursal (llamar y WhatsApp). Pasada la hora límite, la tarjeta deja solo el aviso y el
     contacto; cancelada, ofrece «Reservar otra cita».
   - **Cambiar día u hora:** usa la rejilla de días y horas de la reserva; la tarjeta muestra la hora actual tachada, la
     nueva y «Confirmar el cambio».
   - **Cancelar:** el diálogo centrado de la decisión 13 de ADR-0044, sin cambios.
   - **Lo que no cambia:** el celular, los textos y las reglas de ADR-0044. La cita reservada y los estados de página
     completa siguen en la columna de 760 px.
2. **Nueva sucursal en el modal centrado, en dos pasos**, como las demás altas en la computadora y con la misma lógica que
   el alta en el celular: el paso 1 (nombre, dirección, teléfono y zona horaria) crea la sucursal; el paso 2 guarda su
   horario semanal, un día por fila, con el atajo «Copiar el lunes a los días hábiles». Volver al paso 1 edita la
   sucursal ya creada, nunca una segunda. La tabla de sucursales suma la columna Dirección.
3. **Profesionales y recursos con los filtros de servicios:** Activos, Pausados y Archivados, en la computadora y en el
   celular. En «Archivados» la acción es «Restaurar», que devuelve el estado que tenía (activo o pausado), igual que en
   servicios. La API suma, como en servicios:
   - `archived=true` en el listado, que devuelve solo los archivados;
   - `POST …/:id/restore`, con la misma autorización que archivar (`restore? = destroy?`).

   Son cambios aditivos al contrato publicado: un parámetro opcional y un endpoint nuevo. La matriz de permisos no cambia.
4. **Archivar pide confirmación** en los tres catálogos: un diálogo centrado en la computadora y una hoja inferior en el
   celular, con lo que pasa al archivar y cómo deshacerlo. Después, el aviso trae «Deshacer», que usa «Restaurar».
5. **Un profesional o un recurso con citas por delante no se archiva** (decisión del desarrollador). «Citas por delante»
   son las que están por ocurrir (`scheduled` o `confirmed`, `Appointment::UPCOMING_STATUSES`) y no han terminado
   (`ends_at` posterior a ahora): cuentan también la que empieza en este instante y la que ya empezó sin check-in.
   - El diálogo lo dice con el número de citas y ofrece «Pausar ahora» y «Ver sus citas en la agenda».
   - La API lo hace cumplir aunque se llame sin pasar por el diálogo: `DELETE` responde `422` con el código
     `has_upcoming_appointments` y el número de citas.
   - **Servicios se archiva como hoy:** cada cita guarda una copia del servicio, así que archivarlo no afecta las citas ya
     hechas.

## Alternativas consideradas

| Alternativa | Por qué no |
| --- | --- |
| Mi cita sigue en la columna de 760 px | Desaprovecha el ancho y no se parece a la reserva, que el cliente acaba de usar |
| Nueva sucursal en un solo paso con el horario en otra página | Una sucursal sin horario no recibe reservas, y el usuario no siempre llega a la segunda página |
| Archivar con aviso y el conteo de citas, pero dejar archivar | Las citas quedan con alguien que ya no está en el catálogo; el aviso se ignora |
| Archivar con un aviso general, sin conteo | El mismo problema, con menos información |
| Archivar y cancelar o reasignar solas las citas | Borra o cambia datos del cliente sin que nadie lo decida |

## Consecuencias

- **Positivas:**
  - Mi cita en la computadora queda alineada con la reserva.
  - Las cuatro altas de catálogo usan el mismo modal.
  - Nada archivado se pierde de vista, porque se puede listar y restaurar.
  - Ninguna cita queda con un profesional o recurso archivado.
- **Negativas / costos:**
  - Archivar a alguien con muchas citas exige reasignarlas antes, una por una en la agenda; pausar cubre la urgencia.
  - Dos endpoints de restaurar y un filtro nuevo en el contrato.
  - El `DELETE` de un profesional o recurso con citas por delante responde `422 appointments.has_upcoming_appointments` con
    `details: { upcoming_count, next_starts_at, next_branch_id }` (miembro de extensión `details` de problem+json, nuevo en
    [07-api-contract](../architecture/07-api-contract.md)); archivar toma el mismo cerrojo que la reserva. Si aun así se
    cruza con una reserva y la base lo corta con un deadlock, responde `409 appointments.archive_conflict` y se reintenta.
- **Seguimiento:** se implementa en [M4.07](../milestones/F4-preparacion-pilotos/M4.07-mejoras-de-ui.md).
