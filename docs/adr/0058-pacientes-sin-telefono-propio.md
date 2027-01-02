# ADR-0058: Un cliente puede no tener teléfono propio si tiene un responsable

| Campo | Valor |
| --- | --- |
| Estado | aceptada (enmienda [ADR-0021](0021-cliente-unico-por-empresa.md)); el punto 4 está _por confirmar_ |
| Fecha | 2027-01-02 |
| Origen | Plan del módulo dental aprobado por el desarrollador el 2027-01-02 |

## Contexto

- El teléfono es obligatorio y único por empresa (`uq_customers_company_phone`). Una madre y sus dos hijos no pueden ser hoy tres clientes, y en una clínica dental eso es cotidiano.
- Esa unicidad sostiene la reserva pública (`Customers::FindOrCreate`), la importación y la baja por WhatsApp. Quitarla obligaría a rediseñarlas.
- [13-privacy](../architecture/13-privacy-ley-787.md) ya proponía `customers.guardian_customer_id` para los menores.

## Decisión

1. **Un cliente tiene teléfono propio o tiene un responsable.** `phone_e164` pasa a ser opcional y `guardian_customer_id` apunta a otro cliente
   activo de la misma empresa; un CHECK exige al menos uno de los dos. El índice único del teléfono no cambia.
2. **Un solo nivel:** el responsable no puede tener responsable. No se archiva a un responsable que aún tiene dependientes activos; la pantalla dice quiénes son.
3. **Los avisos del dependiente van al contacto del responsable** y nombran al paciente. El consentimiento se registra para el dependiente, otorgado por su responsable.
4. **Responder «BAJA» desde ese teléfono** detiene los avisos del responsable **y** los de sus dependientes (_por confirmar_).
5. **Vive en `platform/customers`**, no en `dental`: los avisos y la agenda lo necesitan aunque el módulo dental esté apagado.
6. **La reserva pública no cambia:** reserva a nombre del titular del teléfono. Las citas de un dependiente las crea el equipo.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| **Responsable y teléfono opcional** | La regla de unicidad y todo lo que depende de ella siguen igual | Un concepto nuevo en clientes. **Elegida** |
| Permitir teléfonos repetidos | Sin concepto nuevo | La reserva pública no sabría a quién pertenece un número; una baja no sabría a quién aplicar |
| Pacientes como lista dentro del cliente, solo en `dental` | No toca `customers` | El hijo no podría tener citas, historial ni avisos propios |

## Consecuencias

- **Positivas:** cada paciente tiene sus citas, su ficha y sus avisos; sirve también para otros giros.
- **Negativas / costos aceptados:** todo lo que hoy supone un teléfono debe tolerar que falte (ficha, búsqueda, agenda, «Mi cita», exportación).
- **Qué obliga a hacer:** [M7.02](../milestones/F7-clinica-dental/M7.02-dependientes-y-responsable.md), con un barrido de todos los usos de `phone_e164`.

## Cuándo revisarla

Si un adulto sin teléfono ni responsable necesita ser cliente, o si las familias piden reservar para un hijo desde la página pública.
