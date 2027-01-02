# ADR-0056: El módulo dental se construye antes de los pilotos, y F4 cierra con lo terminado

| Campo | Valor |
| --- | --- |
| Estado | aceptada (enmienda el principio 2 de [00-vision](../00-vision.md)) |
| Fecha | 2027-01-02 |
| Origen | Presentación del sistema a quien lo va a promover; plan aprobado por el desarrollador el 2027-01-02 |

## Contexto

- Las clínicas dentales son el mercado con más interés, y además de citas piden un **odontograma**. Sin él, la agenda sola no alcanza para venderles.
- El principio 2 de la visión dice que no se empieza un segundo módulo hasta que el primero se use a diario en pilotos.
  La hoja de ruta dejaba F7 («Segundo módulo») para después de F5 y F6.
- De F4 quedan dos hitos: [M4.04](../milestones/F4-preparacion-pilotos/M4.04-produccion-y-staging.md) (producción y staging),
  que empieza a costar dinero cada mes desde que se monta, y [M4.05](../milestones/F4-preparacion-pilotos/M4.05-privacidad-ley-787.md)
  (privacidad), cuyo diseño cambia en cuanto existen datos clínicos.
- **Interés no es compromiso:** ninguna clínica ha confirmado todavía que usará el sistema.

## Decisión

1. **F7 se adelanta y pasa a ser el módulo dental.** El orden de trabajo es F4 (cerrada) → F7 → M4.05 y M4.04 → F5 → F6.
   El número identifica la fase, no el orden: no se renumera nada.
2. **F4 cierra con lo terminado.** M4.04 y M4.05 conservan su clave y su archivo, y pasan a ser la preparación de F5.
3. **El principio 2 se mantiene, con esta excepción.** El módulo dental es lo que hace falta para conseguir los pilotos de
   ese mercado, no una generalización. Cualquier otro módulo sigue esperando a los pilotos.
4. **Se valida antes de programar la interfaz.** Los diseños se muestran a una o dos clínicas; lo que corrijan entra en los hitos.
5. **Ningún dato de un paciente real entra al sistema** hasta cerrar M4.05 y M4.04 y tener la revisión del abogado.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| **Adelantar F7** | Se vende lo que el mercado pide; la privacidad se diseña una sola vez, con lo clínico incluido | La agenda llega a los pilotos más tarde. **Elegida** |
| Seguir el orden original | Valida primero la agenda | Se paga infraestructura sin clientes y se ofrece un producto que las clínicas ven incompleto |
| Renumerar F7 como F5 | El número coincide con el orden | Unas 35 menciones de F5 y F6 cambian de significado sin cambiar el trabajo |
| Montar solo staging ahora | Una URL para demostrar | Costo y mantenimiento antes de tener qué probar; las demostraciones pueden correr en el equipo del desarrollador |

## Consecuencias

- **Positivas:** F4 queda cerrada; la oferta coincide con el primer mercado; el sistema de módulos se prueba de punta a punta.
- **Negativas / costos aceptados:** se construye con la opinión de pocas clínicas; no hay staging hasta terminar F7, así que
  los problemas de despliegue aparecerán tarde.
- **Qué obliga a hacer:** la hoja de ruta refleja el orden; M4.05 se revisa con [ADR-0057](0057-modulo-dental-limites-y-registro-clinico.md)
  antes de lanzarse, porque un expediente clínico no se puede anonimizar mientras haya que conservarlo.

## Cuándo revisarla

Si las clínicas que vean los diseños no muestran intención de usarlo, o si piden como condición algo fuera de F7 (por ejemplo, abonos).
