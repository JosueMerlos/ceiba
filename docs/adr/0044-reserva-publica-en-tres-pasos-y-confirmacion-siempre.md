# ADR-0044: Reserva pública en tres pasos, confirmación que siempre se envía y autogestión desde el enlace

| Campo | Valor |
| --- | --- |
| Estado | aceptada |
| Fecha | 2026-12-09 (enmendada el 2026-12-15: decisión 13, la reserva en la computadora; y el 2026-12-16: estados dentro de un paso, teléfono y diálogos de la decisión 13; y el 2026-12-17: volver a la reserva desde Mi cita, decisión 11; y el 2026-12-21 por [ADR-0048](0048-mi-cita-en-dos-columnas-alta-de-sucursal-en-modal-y-archivado-seguro.md): Mi cita en dos columnas en la computadora) |
| Origen | Revisión de diseño previa a F3 en el lienzo del rediseño ([fila «Reserva pública en el celular»](https://claude.ai/artifact/WtdEAxnNRBqKiYPFLY2P4N#artboard-RP-Reserva)), con las respuestas del desarrollador del 2026-12-09 |

## Contexto

- La reserva pública es la única pantalla de Ceiba que ve el cliente del negocio. Llega desde WhatsApp o Instagram a un
  celular de gama media o baja, muchas veces con 3G. M3.02 pide reservar en menos de un minuto.
- [ADR-0032](0032-lenguaje-visual-marco-y-hoja.md) (ítem 6) fija el lenguaje visual: fondo blanco, líneas finas, un paso por
  pantalla con barra de progreso, acción principal fija abajo y objetivos táctiles de 44 px. La maqueta de entonces
  (`Final-Reserva`) tenía cuatro pasos y solo dibujaba la elección de día y hora.
- F3 suma lo que pasa después de reservar: los mensajes (M3.01 y M3.03) y la gestión de la cita sin iniciar sesión (M3.04).
  Nada de eso tenía diseño, y M3.01 decía que, sin consentimiento, no se envía ningún mensaje, ni siquiera la confirmación.
- Disponibilidad y reserva ya existen (M1.04, M1.05): la consulta devuelve, por hueco, el profesional asignado cuando se
  pide «cualquiera», y una reserva que pierde la carrera responde `409`.

## Decisión

Diseñaremos la cara pública de F3 como la dibuja el lienzo (filas «Reserva pública en el celular», «Cuando algo sale
distinto» y «Después de reservar»), con estas reglas:

1. **Tres pasos y la confirmación.** 1) Servicios; 2) con quién, qué día y a qué hora, en una sola pantalla; 3) sus
   datos. Después, la pantalla «Cita reservada». La barra de progreso tiene tres tramos, y cada paso muestra arriba lo ya
   elegido con un «Cambiar» que lleva a su paso.
2. **Paso 1, servicios.** La cabecera muestra la empresa con su marca, el horario de hoy de la sucursal y un botón para
   llamar o escribir. Si la empresa tiene varias sucursales, se elige en esa cabecera con una hoja inferior. Hay filtro por
   categoría y se pueden elegir varios servicios, numerados en el orden en que se harán. La barra inferior resume cantidad,
   duración total y precio («se paga en el local»).
3. **Paso 2, con quién y cuándo.** «Cualquiera» viene elegido. Solo aparecen los profesionales que hacen **todos** los
   servicios elegidos, y si nadie los hace juntos se dice y se ofrece volver a cambiar los servicios. Hay una tira de 14
   días, con hoy marcado y los días cerrados tachados y no elegibles, y las horas en dos grupos, Mañana y Tarde, de 48 px.
   Si el día no tiene horas libres, se dice cuál es la siguiente («Ver el lunes 14») y, si había un profesional elegido,
   se ofrece ver las horas con cualquiera. Con «Cualquiera», la reserva envía el `professional_id` concreto del hueco
   elegido, como el panel ([ADR-0043](0043-rediseno-v2-del-panel.md), elección 16), y la pantalla nombra a esa persona.
4. **Paso 3, sus datos.** Se piden nombre y teléfono (+505 fijo y 8 dígitos), un **correo opcional** y una nota opcional
   que se abre a pedido. No se crea una cuenta. Junto al teléfono se avisa: «Le enviaremos la confirmación por WhatsApp a
   este número». Los campos usan 16 px (sin zoom en iOS) y `autocomplete`.
   **Un teléfono que ya es cliente** (decisión del desarrollador, M3.02): el cliente se busca por teléfono y nunca se
   revela si existía; su nombre no cambia y su correo **nunca se sobrescribe**. Si no tenía correo, se guarda el escrito;
   si tenía otro, la reserva no registra consentimiento por correo y la pantalla dice «el correo registrado» sin
   mostrarlo. Un cliente **archivado** con ese teléfono vuelve con los datos de la reserva y sin el correo ni las notas
   anteriores (el número puede ser ya de otra persona).
5. **Recordatorios opcionales, por canal.** Hay una casilla «Recordarme por WhatsApp» y, solo si se escribió un correo,
   otra «Recordarme por correo». Las dos empiezan **sin marcar**, y cada una registra el consentimiento de
   `appointment_reminders` para su canal con `source = public_booking`, con la IP y el navegador como evidencia. Bajo las
   casillas, el enlace al aviso de privacidad abre un resumen en una hoja inferior. **Una casilla no vuelve a otorgar un
   canal que el cliente o el staff retiraron** (decisión del desarrollador, M3.02): basta conocer un teléfono para
   reservar con él, así que un tercero no puede deshacer un retiro. Es la misma regla de la importación: un retiro por
   archivar al cliente no cuenta, y el cliente vuelve a activar el canal desde su enlace o en el mostrador. La respuesta
   es la misma en todos los casos.
6. **La confirmación de la reserva se envía siempre** (decisión del desarrollador). Es parte del servicio que el cliente
   acaba de pedir, no un recordatorio: lleva la finalidad `appointment_confirmation`, que no exige consentimiento, y queda
   en el registro de entregas como cualquier envío. Va por WhatsApp al teléfono y, si dejó correo, también al correo.
   Incluye el enlace para ver, cambiar o cancelar la cita. Por eso la pantalla «Cita reservada» siempre dice adónde se
   envió.
7. **Confirmar sin duplicar.** Al tocar «Confirmar reserva», el botón pasa a «Reservando…» y no acepta otro toque. La
   reserva lleva una `Idempotency-Key` creada al entrar al paso 3.
8. **Estados con salida.** Cada uno dice qué pasó y qué hacer, con el teléfono del negocio a mano:
   - **Cargando:** un esqueleto, nunca una pantalla en blanco.
   - **`409`, la hora se ocupó:** vuelve al paso 2 con «Ese horario acaba de ocuparse», esa hora quitada y los datos
     conservados.
   - **Sin horas libres:** la siguiente hora libre del día que sigue.
   - **`429`, demasiadas reservas:** se pide esperar unos minutos y se ofrece escribir por WhatsApp.
   - **Reservas apagadas** (`public_booking_enabled = false`): botones para llamar y para escribir por WhatsApp.
9. **La marca de la empresa en todo.** La reserva, el correo y la vista de la cita usan el color y el logo de la empresa
   (M2.04); sin marca propia, el verde de Ceiba. En el correo, el remitente visible es el nombre de la empresa y el pie
   dice que se envía con Ceiba en su nombre.
10. **WhatsApp.** La confirmación y el recordatorio son plantillas aprobadas por Meta. El recordatorio lleva «Confirmo mi
    asistencia» si Meta aprueba la plantilla con botones; si no, solo el enlace «Cambiar o cancelar» (aceptado por el
    desarrollador). Los mensajes dicen «Responda BAJA si no desea más recordatorios», y el número solo envía avisos: no se
    conversa por él.
11. **Mi cita, desde el enlace.**
    - **Qué muestra:** el estado, la fecha y la hora, los servicios, con quién, dónde («Cómo llegar») y el total.
    - **Cambiar día u hora:** se mantienen los servicios y la sucursal, y se puede seguir con el mismo profesional o pasar
      a «Cualquiera». La cita actual sigue en pie hasta que se confirma el cambio.
    - **Cancelar:** pide confirmación en una hoja inferior antes de liberar la hora.
    - **Ventana:** dentro de la ventana de la empresa (`cancellation_window_hours`) se puede cambiar o cancelar. Fuera de
      ella, un aviso con llamar y WhatsApp. Un enlace usado, vencido o revocado muestra «Este enlace ya no es válido» con el
      contacto.
    - **Recordatorios:** «Dejar de recibirlos» revoca el consentimiento de ese canal en un toque, y «Volver a activar» lo
      otorga de nuevo, los dos con `source = self_service` (enmienda de M3.04). Hay un bloque por canal (WhatsApp y, si el
      cliente tiene correo, correo). Solo se muestran con un enlace enviado al cliente, no con el de la respuesta de la
      reserva.
    - **Volver a la reserva** (enmienda del 2026-12-17, arreglo pedido por el desarrollador; el tablero no lo dibuja): en
      todas las vistas con cabecera, la empresa (logo o iniciales y nombre) lleva a `/c/:slug` cuando se conocen sus
      datos, y la vista de la cita tiene «Reservar otra cita» como enlace de texto debajo de la nota de plazo. Al
      reprogramar, el botón atrás sigue volviendo a la cita. La reserva empieza vacía: ni la URL ni el `Referer` de esa
      navegación llevan el token.
12. **Celular primero.** Se diseña a 360 px. La acción principal va fija abajo, con una línea de resumen viva
    (`aria-live`), y las filas deslizables (categorías, profesionales y días) no muestran barra de desplazamiento. Por
    debajo de 1024 px de ancho, esto es todo lo que hay: la computadora se rige por la decisión 13.
13. **En la computadora, «Su cita» fija al costado** (enmienda del 2026-12-15, opción A del lienzo, elegida por el
    desarrollador). Desde 1024 px de ancho la reserva deja de ser la columna del celular centrada con márgenes vacíos:
    - **Distribución:** una cabecera de ancho completo con la empresa, el horario de hoy, la sucursal y el teléfono (un
      botón que abre el contacto: llamar o WhatsApp);
      debajo, un indicador de los tres pasos con su nombre, que permite volver a un paso ya cumplido. El contenido va a
      la izquierda y la tarjeta «Su cita» a la derecha, en un contenedor de hasta 1160 px.
    - **«Su cita»:** se queda fija al desplazar y muestra los servicios con su precio, con quién, cuándo y el total («se
      paga en el local»). Lleva el botón principal del paso («Continuar» o «Confirmar reserva») y la línea de lo que
      falta, que es la región viva (`aria-live`) de la decisión 12: no hay barra inferior ni un segundo resumen vivo.
    - **Cada paso aprovecha el ancho:** los servicios en una rejilla; los días de la semana en una fila de siete, con
      flechas para pasar a la siguiente (siguen siendo 14 días); las horas en una rejilla; los datos en dos columnas.
    - **Cita reservada y estados de página completa** (decisiones 8 y 11): una sola columna centrada de hasta 760 px, sin
      tarjeta lateral. **Mi cita** va en dos columnas, con la tarjeta «Qué puede hacer» fija a la derecha (enmienda del
      2026-12-21, [ADR-0048](0048-mi-cita-en-dos-columnas-alta-de-sucursal-en-modal-y-archivado-seguro.md), decisión 1). Los estados de página completa son cargando, reservas apagadas, no encontrado y error
      de carga. El `409`, sin horas y el `429` son avisos dentro de su paso, que conserva la tarjeta y su botón: el `409`
      vuelve al paso 2 (enmienda del 2026-12-16, decisión del desarrollador).
    - **Hojas:** las hojas inferiores del celular (sucursal, contacto, aviso de privacidad y cancelar de Mi cita) se abren
      como diálogo centrado, el mismo componente con el mismo foco atrapado y cierre con Escape.
    - **Lo que no cambia:** el celular, los tres pasos, los textos, las reglas de las decisiones 1 a 11 y los objetivos
      de 44 px. Son los mismos componentes reacomodados con CSS en un punto de quiebre, sin una segunda aplicación ni
      dependencias nuevas, dentro del presupuesto de JS de [ADR-0015](0015-reserva-publica-app-separada.md).

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| Cuatro pasos, uno por cada elección (la maqueta `Final-Reserva`) | Cada pantalla es más simple | Un paso más hasta la hora, y elegir profesional sin ver sus horas lleva a callejones sin salida; aleja el objetivo de reservar en menos de un minuto |
| **Tres pasos, con profesional, día y hora juntos** | Las horas cambian a la vista al elegir a la persona; menos toques | Pantalla del paso 2 más larga (se desplaza en 360 px). **Elegida** |
| Una sola pantalla, como la nueva cita del panel (ADR-0043, elección 16) | Ningún cambio de pantalla | En 360 px queda demasiado densa para alguien que reserva por primera vez; el panel lo usa personal entrenado |
| Enviar la confirmación solo con consentimiento | Una única regla de consentimiento para todo | Quien no marca recordatorios se queda sin comprobante ni enlace para cambiar la cita. **Descartada por el desarrollador** |
| Sin correo en la reserva (solo nombre y teléfono, como decía M3.02) | Un dato personal menos | El correo es el canal de respaldo de M3.03; sin él, quien no usa WhatsApp no recibe nada. **Se pide opcional, por decisión del desarrollador** |
| En la computadora: la columna del celular centrada (lo que entregó M3.02) | Nada que hacer | Márgenes vacíos, botón de 600 px pegado al borde inferior lejos del contenido y una semana partida en una fila deslizable |
| **En la computadora: contenido a la izquierda y «Su cita» fija a la derecha** | El botón vive junto a lo elegido; mismo patrón que la nueva cita del panel; conserva los tres pasos | Dos distribuciones que probar (360 y 1280 px). **Elegida por el desarrollador** (decisión 13) |
| En la computadora: el negocio en un panel a la izquierda y los pasos a la derecha | Más presencia de la marca | El flujo queda más angosto; la API pública no trae descripción ni WhatsApp del negocio para llenar el panel |
| En la computadora: los tres pasos a la vista en columnas | Lo más rápido | Contradice la decisión 1 y obliga a rehacer los E2E del paso a paso |
| Casilla de consentimiento marcada por defecto | Más recordatorios enviados | Contraria a la Ley 787 (consentimiento expreso) y a M3.02 |

## Consecuencias

- **Positivas:**
  - El cliente reserva en tres pasos, siempre recibe la confirmación con su enlace y puede gestionar la cita sin llamar.
  - Los estados raros (`409`, `429`, sin horas, reservas apagadas) tienen salida, y el teléfono del negocio está siempre
    a mano.
- **Negativas / costos aceptados:**
  - Una finalidad nueva sin consentimiento (`appointment_confirmation`), cuya base legal (ejecución del servicio pedido)
    verificó el abogado el 2026-12-14 (ver [13](../architecture/13-privacy-ley-787.md)).
  - El correo es un dato personal más.
  - Quien conoce el teléfono de un cliente **sin correo** puede dejarle el suyo con una reserva, y desde entonces los
    correos de ese cliente le llegan a él. Se acepta porque completar el correo es la forma en que un cliente de
    WhatsApp lo agrega; el negocio ve y corrige el correo en la ficha, y la confirmación por WhatsApp sigue yendo al
    teléfono. Del mismo modo, reservar con el teléfono de un cliente archivado lo restaura con los datos nuevos.
  - La pantalla del paso 2 se desplaza en 360 px.
- **Qué obliga a hacer:**
  - **M3.01:** `Notifications.deliver` distingue las finalidades que exigen consentimiento (`appointment_reminders`) de
    las transaccionales (`appointment_confirmation`), y el registro de entregas guarda la finalidad.
  - **Documentos:** se actualizan [13-privacy-ley-787](../architecture/13-privacy-ley-787.md) y el aviso de privacidad (M4.05).
  - **M3.02:** se dibuja como el lienzo, con el correo opcional y una casilla por canal.
  - **M3.03:** envía la confirmación de las reservas públicas y define las dos plantillas de Meta.
  - **M3.04:** la vista «Mi cita» como el lienzo.
  - **Pruebas:** los E2E de F3 corren en un viewport de 360 px, y el de la reserva también a 1280 px.
  - **M3.06:** la reserva en la computadora (decisión 13), y Mi cita (M3.04) nace con la columna centrada.

## Cuándo revisarla

- Si los pilotos muestran abandono en el paso 2 (medido por paso en staging) o reservas a la persona equivocada con
  «Cualquiera».
- Si el abogado concluye que la confirmación necesita consentimiento.
- Si Meta rechaza la plantilla de confirmación sin opt-in explícito: entonces la casilla de WhatsApp pasaría a cubrir
  también la confirmación.
