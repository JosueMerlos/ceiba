# ADR-0054: La ficha de catálogo es un modal centrado, y las ausencias se registran por día completo o dentro del horario

| Campo | Valor |
| --- | --- |
| Estado | aceptada (enmienda la elección 3 de [ADR-0043](0043-rediseno-v2-del-panel.md) para los catálogos y la decisión «en la computadora no cambia nada» de [ADR-0047](0047-panel-en-el-celular-estilos-de-marca-e-inicio-por-permiso.md)) |
| Fecha | 2026-12-25 |
| Origen | Uso del panel por el desarrollador; diseños aprobados por él el 2026-12-25 en el lienzo, página [«Ajustes de catálogo y ausencias»](https://claude.ai/artifact/WtdEAxnNRBqKiYPFLY2P4N#page-ajustes8) |

## Contexto

- **La ficha de un registro no tiene espacio.** Servicios, profesionales, recursos y sucursales se consultan en una tarjeta
  flotante a la derecha. Con «Editar» y «Archivar» en el pie, cada botón pide todo el ancho, no se encoge, y «Archivar»
  queda fuera de la vista. En servicios se suman los valores de la sucursal, con dos botones más.
- **El formulario de servicio se ve desordenado.** La ayuda de «Categoría» desalinea «Nombre», y los tiempos sugeridos
  de preparación pasan a una segunda fila.
- **Una ausencia siempre pide horas.** El prototipo aprobado del profesional tenía «Todo el día», pero no se programó. Las listas de horas empiezan a las 12:00 a. m., así que se pueden elegir horas en las que nadie atiende.

## Decisión

1. **La ficha es un modal centrado** en servicios, profesionales, recursos y sucursales. «Archivar» va a la izquierda del
   pie, discreto, y «Editar» a la derecha. Los valores de la sucursal van en un recuadro con sus propios botones.
   «Editar» reemplaza la ficha: nunca hay un modal sobre otro, salvo la confirmación de archivar.
2. **En el celular** la ficha sigue a pantalla completa: «Editar» fijo abajo y «Archivar» en la barra superior.
3. **La agenda no cambia:** el detalle de la cita y las llegadas siguen en su tarjeta flotante, porque ahí importa ver la agenda.
4. **El formulario de servicio es más ancho** (860 px), con los campos alineados arriba y los tiempos sugeridos en una fila.
5. **«Todo el día» viene activado** en una ausencia nueva y solo pide fechas. «Hasta» incluye ese día. Se guarda como el
   intervalo que va de las 00:00 del primer día a las 00:00 del día siguiente al último, en la zona de la sucursal, sin cambiar la tabla.
6. **Por horas, solo se ofrecen las del horario efectivo** de ese día, con atajos por franja. Si ese día no atiende, la
   pantalla lo dice y ofrece registrar el día completo. Es una ayuda de la interfaz: el servidor sigue aceptando otras horas.
7. **Lo que ya existe se respeta:** las ausencias con otras horas se muestran tal cual, y registrar una ausencia no cancela citas; la pantalla lo dice.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| **Modal centrado** | Espacio para datos y acciones; igual que crear y editar | Tapa la lista mientras se consulta. **Elegida** |
| Tarjeta lateral con los botones corregidos | Deja ver la lista | Sigue estrecha: los valores de la sucursal apilan sus botones |
| Guardar «todo el día» en una columna nueva | Dato explícito | Cambia la tabla para algo que el intervalo ya expresa |
| Rechazar en el servidor las horas fuera del horario | Regla única | Rompe ausencias válidas cuando el horario cambia después |

## Consecuencias

- **Positivas:** ninguna acción queda fuera de la vista; una ausencia de un día se registra sin elegir horas.
- **Negativas / costos aceptados:** para comparar registros hay que cerrar la ficha; un día completo se deduce de sus
  medianoches, así que cambiar la zona de una sucursal cambiaría cómo se muestran sus ausencias anteriores.
- **Qué obliga a hacer:** se implementa en [M4.08](../milestones/F4-preparacion-pilotos/M4.08-ajustes-de-catalogo-y-ausencias.md), que actualiza [08-frontend](../architecture/08-frontend.md) y prueba que los botones de la ficha quedan dentro de la vista.

## Cuándo revisarla

Si en los pilotos el equipo pide comparar registros sin cerrar la ficha, o si aparecen ausencias fuera del horario creadas por error desde otro cliente de la API.
