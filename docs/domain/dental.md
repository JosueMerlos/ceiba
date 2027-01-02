# Dominio: clínica dental

> Módulo `dental` (`backend/packs/modules/dental`). Decisiones: [ADR-0057](../adr/0057-modulo-dental-limites-y-registro-clinico.md), [ADR-0058](../adr/0058-pacientes-sin-telefono-propio.md).
> Hitos: [F7](../milestones/F7-clinica-dental/). **Diseño aprobado, sin implementar:** cada hito ajusta este documento a lo que construya.

## Alcance

**Incluye:** ficha del paciente, odontograma, plan de tratamiento, notas clínicas y presupuesto.

**Excluye por ahora:** abonos y caja, radiografías e imágenes, periodontograma, recetas, ortodoncia, laboratorio, firma del paciente y facturación.

## Tres cosas que no se mezclan

| | Responde a | Código | Se ve en el odontograma |
| --- | --- | --- | --- |
| **Hallazgo** | ¿Qué tiene el paciente? | `Dental::Finding` | Rojo si es un problema; azul si ya existía y está bien |
| **Tratamiento planificado** | ¿Qué se le va a hacer? | `Dental::Treatment`, `planned` | Contorno discontinuo |
| **Tratamiento realizado** | ¿Qué se le hizo aquí? | `Dental::Treatment`, `performed` | Azul relleno |

El color nunca es la única señal: cada estado tiene además su trazo y su texto.

## «Se aplica a»

Cada servicio que se usa como tratamiento dice sobre qué se aplica. Al elegirlo, el odontograma pide justo eso.

| Valor | Código | Pide | Ejemplos |
| --- | --- | --- | --- |
| Caras de una pieza | `surfaces` | 1 pieza y de 1 a 5 caras | Resina, sellante |
| Una pieza | `tooth` | 1 pieza | Extracción, endodoncia, corona |
| Varias piezas | `teeth` | 2 o más piezas de una arcada, cada una pilar o póntico | Puente |
| Arcada | `arch` | Superior o inferior | Prótesis total, férula |
| Boca completa | `mouth` | Nada | Limpieza, diagnóstico, radiografía panorámica |

- Un servicio sin este dato se agenda como siempre, pero no aparece entre los tratamientos.
- Cambiarlo solo afecta a los tratamientos nuevos: cada tratamiento guarda el alcance con que se registró.
- Un puente es **un** tratamiento con un precio, no uno por pieza.
- El cuadrante no se incluye. Se agrega si las clínicas lo cobran así.

## Piezas y caras

- Numeración internacional de dos dígitos (FDI): permanentes 11–18, 21–28, 31–38 y 41–48; temporales 51–55, 61–65, 71–75 y 81–85. Cualquier otro número se rechaza en la base.
- Caras: vestibular, lingual o palatina, mesial, distal, y oclusal o incisal.
- La dentición inicial sale de la edad (temporal, mixta o permanente) y se puede cambiar. Las piezas supernumerarias se anotan en texto.

## Entidades

| Entidad | Tabla | Guarda |
| --- | --- | --- |
| Ficha | `dental_patients` | 1:1 con el cliente: fecha de nacimiento, antecedentes (cifrados) y constancia del consentimiento |
| Alerta | `dental_patient_alerts` | Alergia, condición, medicamento u otra; texto cifrado |
| Dato del servicio | `dental_service_settings` | 1:1 con el servicio: «Se aplica a» y símbolo en el odontograma |
| Dato del profesional | `dental_professional_settings` | 1:1 con el profesional: código MINSA |
| Hallazgo | `dental_findings` | Condición, pieza, caras, autor y fecha |
| Tratamiento | `dental_treatments` y `dental_treatment_teeth` | Servicio, alcance, piezas y caras, estado, profesional, y copia de nombre, precio y moneda |
| Plan | `dental_plans` | Nombre, estado, orden de sus tratamientos y, al aceptarse, fecha, quién lo registró y el presupuesto si lo hubo |
| Nota clínica | `dental_notes` | Texto cifrado, autor, fecha y hora, y la cita si la hay |
| Presupuesto | `dental_budgets` | Copia fija de un plan en una fecha: número, vigencia y total |

## Estados

```mermaid
stateDiagram-v2
  direction LR
  state "Tratamiento" as T {
    [*] --> planned
    [*] --> performed: se registra ya hecho
    planned --> performed: lo confirma el odontólogo
    planned --> discarded: ya no se hará
  }
  state "Plan" as P {
    [*] --> draft
    draft --> accepted: el paciente acepta
    accepted --> completed: no queda nada planificado
    draft --> closed
    accepted --> closed: el paciente no sigue
  }
```

## Reglas

1. **Nada clínico se edita ni se borra.** Hallazgos, tratamientos realizados y notas se anulan con motivo, autor y fecha. Solo un tratamiento `planned` puede cambiar de precio, orden o profesional.
2. **Un paciente tiene a lo sumo un plan aceptado.** Puede haber varios borradores para comparar alternativas.
   **Se acepta el plan, una sola vez.** Se puede registrar desde el plan o desde un presupuesto emitido; en ese caso queda guardado qué presupuesto aceptó. El presupuesto no tiene una aceptación propia.
3. **El precio se copia** del servicio en la sucursal al agregar el tratamiento. Si el servicio cambia después, el plan no.
   El precio de un tratamiento planificado se puede ajustar; se conserva el de lista y quién lo cambió (_por confirmar por el desarrollador_).
4. **Un hallazgo puede originar un tratamiento**, y queda resuelto cuando ese tratamiento se realiza.
5. **Completar una cita no marca nada como realizado.** El odontólogo confirma qué hizo.
6. **Reprogramar una cita conserva sus tratamientos**, aunque la agenda cree una cita nueva ([ADR-0019](../adr/0019-reprogramar-crea-cita-nueva.md)). Cancelarla o faltar los devuelve a «por agendar».
7. **El odontograma de una fecha pasada se puede reconstruir:** es la suma de lo registrado hasta ese día.

## Qué toma de la plataforma y de la agenda

| Necesita | Cómo lo obtiene |
| --- | --- |
| Pacientes | `Customers::Lookup`: nombre y responsable |
| Servicios, profesionales y citas | `platform/scheduling`, solo lectura |
| Citas reprogramadas, canceladas o sin asistencia | Eventos `appointments.appointment_*.v1` |
| Agendar un tratamiento | El panel abre la «Nueva cita» actual con paciente y servicios ya elegidos |
