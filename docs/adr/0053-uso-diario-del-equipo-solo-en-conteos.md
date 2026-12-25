# ADR-0053: El uso diario del equipo se guarda como marca del día y al cerrarlo queda solo el número

| Campo | Valor |
| --- | --- |
| Estado | `aceptada` |
| Fecha | 2026-12-25 |
| Origen | M4.06b: métricas de los pilotos. Aprobada por el desarrollador (opción A) |

## Contexto

Las métricas de los pilotos piden cuántas personas del equipo de cada negocio usan el panel cada día. `sessions.last_seen_at`
guarda solo el último uso, así que no permite contar días pasados. Saber quién entró cada día es un dato personal que la métrica
no necesita.

## Decisión

- Guardaremos en `team_activity_marks` una marca de **organización, persona y día**, sin hora, IP, dispositivo ni ruta. La crea la
  primera petición autorizada del día de una persona del equipo. El día es el del reloj del negocio.
- Una tarea diaria (`Access::CloseTeamActivityDaysJob`, 07:20 UTC) deja en `team_activity_days` **solo el número** de cada día
  terminado y **borra las marcas**, en la misma transacción. En Nicaragua una marca vive como mucho unas 25 horas; en cualquier
  zona, menos de 48, salvo que la tarea falle (entonces las borra la siguiente ejecución).
- Ambas tablas son de tenant (RLS, FKs) y no se actualizan: la base rechaza `UPDATE`.
- El modo soporte y las claves de API no cuentan.
- Marcar no puede hacer fallar ni demorar la petición: espera un bloqueo como mucho 200 ms y cualquier error se reporta y se
  ignora. Una entrada en caché evita repetir la consulta durante el resto del día.
- Los días anteriores al despliegue, y el primer día (incompleto), son «sin dato», no cero. El primer cierre de cada negocio deja
  ese día aunque nadie haya entrado: desde el siguiente, un día sin nadie es cero. Si el despliegue o el alta ocurren entre la medianoche y el primer
  cierre de ese mismo día, el día «sin dato» es el anterior y el primero cuenta aunque esté incompleto.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| Seudónimo en lugar de la persona | No guarda el id | Sigue siendo dato personal y añade complejidad |
| Conjunto en Redis y luego el número | Sin tablas | Si Redis se vacía se pierde el día sin aviso |
| Deducirlo de los registros de ingreso y auditoría | Nada nuevo | Cuenta de menos: una sesión abierta no vuelve a ingresar |
| Conservar la marca todo el piloto | Permite análisis por persona | Guarda la asistencia de cada persona sin necesidad |

## Consecuencias

- **Positivas:** la cifra es exacta y el dato personal dura un día.
- **Negativas / costos aceptados:** no se puede saber después quién usó el panel; un día mal cerrado no se puede recalcular. Una
  agenda abierta se refresca sola y cuenta como uso, también pasada la medianoche.
- **Qué obliga a hacer:** los specs de la marca y del cierre (dos organizaciones, soporte, claves de API, repetición de la tarea)
  y la suite de aislamiento, que incluye las dos tablas como inmutables.

## Cuándo revisarla

Si se necesita saber el uso por persona, o el primer negocio en una zona horaria donde 07:20 UTC no deje cerrar el día anterior a
tiempo.
