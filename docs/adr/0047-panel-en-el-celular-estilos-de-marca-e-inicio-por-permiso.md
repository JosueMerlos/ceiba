# ADR-0047: Panel en el celular a pantalla completa, estilos de marca sugeridos e inicio por permiso

| Campo | Valor |
| --- | --- |
| Estado | aceptada (enmienda, por debajo de 1024 px, la elección 2 de [ADR-0043](0043-rediseno-v2-del-panel.md)) |
| Fecha | 2026-12-15 |
| Origen | Revisión del panel en el celular con capturas del desarrollador y propuestas en el lienzo ([página «Panel: marca, celular e inicio»](https://claude.ai/artifact/WtdEAxnNRBqKiYPFLY2P4N#artboard-P3-Marca)); el desarrollador aceptó las recomendaciones el 2026-12-15 |

## Contexto

- El panel se diseñó para la computadora ([ADR-0043](0043-rediseno-v2-del-panel.md)). En un celular de 360 px:
  - Los catálogos (servicios, profesionales, recursos) son tablas que se cortan a la derecha.
  - El detalle es una tarjeta flotante de unos 320 px encima de la tabla.
  - Crear y editar abre un modal central que recorta las pestañas. En el horario del profesional, los avisos de franja
    desbordan.
- **Sucursales:** el horario se edita en una rejilla de horas que se corta, y el formulario solo pide el nombre y la zona
  horaria. La API guarda dirección y teléfono al crear, y la reserva los muestra, pero no hay forma de cambiarlos: no
  existe un endpoint para editar una sucursal, aunque el permiso `platform.branch.update` está declarado.
- **Marca:** ofrece tres fuentes, pero los colores se escriben a mano. La mayoría de los negocios piloto no tiene una
  paleta propia.
- **Inicio:** hoy es una rejilla de accesos a los módulos. Además:
  - quien atiende entra para ver la agenda, y quien administra quiere ver cómo va el negocio;
  - existe la pestaña «Resumen de citas» (`/agenda/summary`, permiso `appointments.appointment.count`), pero vacía;
  - [M4.06](../milestones/F4-preparacion-pilotos/M4.06-metricas-de-producto.md) ya planea un «Resumen» según los
    permisos de reportes.

## Decisión

1. **En el celular, ver y editar ocupan toda la pantalla.** Por debajo de 1024 px, en servicios, profesionales, recursos
   y sucursales:
   - **Lista:** filas (o tarjetas en sucursales) con nombre, un dato de apoyo y el estado. Las tablas quedan para la
     computadora.
   - **Detalle:** pantalla completa con «Atrás», como ruta propia. El botón «Atrás» del teléfono la cierra y no saca del
     panel.
   - **Crear y editar:** pantalla completa con «Cerrar» arriba y la acción de guardar fija abajo, como la nueva cita en el
     celular ([ADR-0043](0043-rediseno-v2-del-panel.md), elección 16). Salir con cambios pide confirmar en una hoja
     inferior. Las pestañas de profesionales y recursos se conservan, en una fila deslizable.
   - **Solo lectura:** el detalle sin acciones y con el aviso de quién puede cambiarlo (principio 3 del rediseño).
   - **En la computadora no cambia nada:** tabla, tarjeta flotante y modal central siguen como en ADR-0043.
2. **Horarios en el celular, un día por fila.** Cada día lleva su interruptor, sus franjas como píldoras que se tocan para
   editarlas en una hoja inferior, y «+ Franja». Los avisos de «fuera del horario de la sucursal» van debajo del día, a todo
   el ancho. La rejilla de horas solo se usa en pantallas anchas.
3. **La sucursal guarda dirección y teléfono desde el panel.** El alta tiene dos pasos (datos y luego horario, con
   atajos). El nombre, la dirección y el teléfono se editan después con un endpoint nuevo, `PATCH /api/v1/branches/:id`,
   con el permiso `platform.branch.update` ya declarado; la zona horaria solo se elige al crear. La matriz de permisos no
   cambia.
4. **Marca con tres estilos sugeridos y «Personalizado».** Cada estilo fija los tres colores y la fuente:

   | Estilo | Fuente | Principal | Secundario | Acento | Principal con texto blanco |
   | --- | --- | --- | --- | --- | --- |
   | Bosque | Figtree | `#1D6C4E` | `#E3EFE7` | `#F3E3B8` | 6,4:1 |
   | Ciruela | Lora | `#6B2D5C` | `#F3E8EF` | `#EBD9B0` | 9,7:1 |
   | Marino | Nunito | `#1D4F7A` | `#E4EEF6` | `#FADBD2` | 8,6:1 |

   Elegir un estilo llena los campos existentes. Cambiar cualquier color o la fuente pasa a «Personalizado», que es
   simplemente que no coincide con ningún estilo. **El estilo no se guarda**: no hay campo nuevo en la API ni en la base,
   y el panel lo deduce comparando los valores guardados con los estilos.
5. **El inicio depende del permiso, nunca del nombre del rol.**
   - Quien tiene `appointments.appointment.count` (hoy `org_owner`, `org_admin`, `company_manager` y `branch_manager`)
     llega al **Resumen**.
   - El resto llega a la **agenda**.
   - Si el módulo de citas está apagado, el inicio sigue siendo la rejilla de accesos.
6. **El Resumen es la vista de [M4.06](../milestones/F4-preparacion-pilotos/M4.06-metricas-de-producto.md),** en la ruta
   `/agenda/summary` que hoy está vacía; el inicio la muestra.
   - **Alcance:** sigue el selector de sucursal. «Todas» muestra la empresa, y una sucursal muestra la suya (un
     `branch_manager` solo ve las suyas).
   - **Periodos:** mes, trimestre y año en la hora de la empresa, con navegación al periodo anterior.
   - **Contenido:**
     - citas atendidas, ausencias y reservas en línea;
     - citas por día, semana o mes;
     - servicios más pedidos;
     - profesionales con más citas;
     - citas por sucursal;
     - origen de las citas.
   - **Solo conteos:** ningún cliente por nombre.
   - **Definiciones:** «Atendidas» son las completadas; las canceladas no cuentan y las ausencias van aparte.
7. **Los gráficos se dibujan sin librería.** Son barras simples con HTML y CSS (o SVG), con el valor en texto, un
   resumen accesible y la tabla de datos al alcance. No se agrega una dependencia de gráficos.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| Mantener el modal central y la tarjeta flotante en el celular | Ningún cambio | Pestañas recortadas, avisos desbordados y una tarjeta encima de una tabla que ya se corta |
| **Pantalla completa por debajo de 1024 px** | Mismo patrón que la nueva cita; espacio para cada campo; «Atrás» funciona | Dos presentaciones del mismo formulario que probar. **Elegida** |
| Rejilla de horas con desplazamiento lateral en el celular | Igual que en la computadora | En 360 px no cabe ni medio día; arrastrar con el dedo choca con desplazar |
| Guardar el estilo elegido (`brand_preset`) | Se sabe qué estilo eligió | Campo nuevo en la API y la base para algo que se deduce de los valores. **Descartada** |
| Inicio según el nombre del rol | Directo | Prohibido por [04-access-control](../architecture/04-access-control.md); se rompe con roles nuevos |
| Un tablero nuevo aparte de M4.06 | Libertad de diseño | Dos vistas de métricas que mantener. **Descartada** |
| Una librería de gráficos | Más tipos de gráfico | Peso y una dependencia más para barras que el CSS resuelve |

## Consecuencias

- **Positivas:**
  - El panel se usa de verdad desde el celular, que es donde la recepción y los dueños lo abren entre cita y cita.
  - La reserva puede mostrar la dirección y el teléfono de cada sucursal.
  - Quien administra ve el negocio al entrar.
- **Negativas / costos aceptados:**
  - Cada formulario de catálogo tiene dos presentaciones (pantalla completa y modal); comparten campos y validación, no
    se duplican.
  - El resumen depende de los endpoints de reportes de M4.06.
- **Qué obliga a hacer:**
  - [M3.07](../milestones/F3-reserva-publica/M3.07-catalogos-y-sucursales-en-el-celular.md): catálogos y sucursales en
    el celular, y el `PATCH` de sucursal.
  - [M3.08](../milestones/F3-reserva-publica/M3.08-estilos-de-marca-sugeridos.md): estilos de marca.
  - [M4.06](../milestones/F4-preparacion-pilotos/M4.06-metricas-de-producto.md): el resumen como inicio, con este
    contenido.

## Cuándo revisarla

- Si los pilotos piden editar en el celular algo que hoy solo se ve (por ejemplo, la rejilla de horas).
- Si un negocio necesita conservar su estilo aunque cambie un color (entonces sí se guardaría el estilo).
- Si el resumen necesita gráficos que las barras no resuelven.
