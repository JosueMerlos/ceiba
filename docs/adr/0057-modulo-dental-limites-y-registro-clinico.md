# ADR-0057: Módulo dental: un solo pack, la agenda se lee por un puerto de plataforma y el registro clínico no se borra

| Campo | Valor |
| --- | --- |
| Estado | aceptada, salvo los puntos marcados _por confirmar_; lo legal lo valida un abogado antes de usar datos reales |
| Fecha | 2027-01-02 |
| Origen | Plan del módulo dental aprobado por el desarrollador el 2027-01-02 ([ADR-0056](0056-el-modulo-dental-se-adelanta-a-los-pilotos.md)) |

## Contexto

- El módulo necesita **leer** servicios, profesionales y citas. Viven en `modules/appointments`, que ningún otro pack puede
  usar (`visible_to: []`): los módulos solo se hablan por eventos. Una lista de servicios para elegir un tratamiento es una
  pregunta síncrona, y el [playbook](../playbooks/add-a-module.md) lo llama señal de que falta una capacidad de plataforma.
- **El giro no es un módulo** ([ADR-0011](0011-el-giro-no-es-un-modulo.md)): nada puede depender de `business_type`.
- Hoy el rol `professional` no abre clientes y el modo soporte recibe **todo** permiso terminado en `read`.
- **Norma del expediente clínico del MINSA** (Normativa 004, leída en una copia de 2013): obliga a clínicas privadas; cada nota
  lleva fecha, hora, nombre, firma y código de quien escribe (23); un error se corrige sin ocultar lo anterior (25); no se suprime
  ni se modifica ninguna parte (28); se conserva 5 años en activo y 5 más en pasivo desde la última atención (32 a 34).
- **Ley 787:** la salud es un dato sensible. El artículo 8.b permite a las clínicas tratarla; el artículo 7.c del reglamento pide
  consentimiento expreso para datos sensibles.
- [DentalPin](https://github.com/dentalpin/dentalpin) resuelve un problema parecido, pero su licencia (BSL 1.1) excluye un SaaS comercial para clínicas dentales.

## Decisión

1. **Un solo pack, `modules/dental`** (key `dental`, `requires [:appointments]`): ficha del paciente, odontograma, planes, notas
   clínicas y presupuestos. El modelo está en [domain/dental](../domain/dental.md). Se muestra porque el módulo está activo, no por el giro.
2. **Puerto de lectura `platform/scheduling`.** Define objetos de valor (servicio, profesional y, desde M7.07, cita) y quién los
   provee; `appointments` se registra como proveedor al arrancar, igual que otros packs ya se registran en `Access` y en
   `Customers::Archive`. Es solo de lectura y no expone contacto, notas ni horarios. Lo que **cambia** en la agenda le llega a `dental` por eventos.
3. **Las tablas de `dental` sí tienen claves foráneas** compuestas a `services`, `professionals`, `appointments` y `customers`: la base garantiza que un tratamiento no apunte a otra empresa.
4. **«Se aplica a» pertenece a `dental`**, en una tabla 1:1 con el servicio. `services` no cambia.
5. **Lo clínico no se edita ni se borra.** Un hallazgo, un tratamiento realizado o una nota se **anula** con motivo, autor y fecha, y sigue
   visible como anulado. Lo impone la base con un trigger, como en `audit_events`. Cada registro guarda una copia del nombre y del código MINSA de quien lo hizo.
6. **Quién ve qué:**

   | | Odontólogo (`professional`) | Recepción | Encargados de empresa y sucursal (_por confirmar_) | Dueño y administrador | Soporte de Ceiba |
   | --- | --- | --- | --- | --- | --- |
   | Alertas del paciente | ver y editar | ver | ver | — | — |
   | Odontograma, antecedentes y notas clínicas | ver y editar | — | — | — | — |
   | Plan y precios | ver y editar | ver, agendar y registrar que el paciente aceptó (_por confirmar_) | igual que recepción | — | — |
   | Presupuesto | ver y emitir | ver y emitir | ver y emitir | — | — |
   | «Se aplica a» de cada servicio | ver | ver | encargado de empresa: editar | — | — |

   Quien dirige y además atiende recibe también el rol `professional`; los permisos se suman. Solo escribe lo clínico quien tiene el permiso **y** es un
   profesional activo de la empresa. El odontólogo ve nombre, edad y responsable del paciente, no su teléfono ni su correo (_por confirmar_), y no agenda: hoy tampoco puede crear citas. Recepción no agrega tratamientos ni cambia precios.
7. **El soporte no ve nada del módulo**, ni siquiera el plan: un tratamiento ya revela salud. El manifiesto puede marcar un permiso como no disponible en soporte, y todos los de `dental` nacen así.
8. **Abrir una ficha clínica se audita** por id, sin contenido. El texto clínico libre va cifrado y nunca viaja en eventos, auditoría, logs ni mensajes al paciente.
9. **Consentimiento para datos de salud** (_por confirmar_): la ficha registra la fecha, el medio y quién lo recibió. Si falta, avisa pero no bloquea la atención.
10. **Dibujo propio:** un componente SVG de Ceiba. Puede usar los dibujos de
    [React-Advanced-Odontogram](https://github.com/ZoliQua/React-Advanced-Odontogram) (MIT), aligerados y con su aviso de licencia. No se agrega esa librería como dependencia.
11. **De DentalPin solo se toman ideas y flujos.** Su código, dibujos, textos y catálogos no se copian ni se entregan a quien programa.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| **Puerto de lectura en `platform`** | Conserva los límites; no toca disponibilidad ni reserva | Una pieza más que mantener. **Elegida** |
| Mover servicios y profesionales a `platform` | Más limpio a largo plazo | Cambia modelos, permisos y rutas publicadas en lo más delicado del sistema; se puede hacer después detrás del mismo puerto |
| Abrir `visible_to` de `appointments` a `dental` | Inmediato | Rompe la regla que mantiene separados los módulos |
| Catálogo propio de `dental` alimentado por eventos | Independencia total | Dos precios para un mismo servicio que pueden diferir |
| Varios módulos (odontograma, planes, presupuesto…) | Activación por partes | Ninguno sirve solo, y se hablarían por eventos entre sí |
| Incorporar la librería MIT completa | Menos código de dibujo | Trae interfaz y estado propios y 22 MB sin comprimir; el panel está en 217 de 220 KiB de carga inicial |
| Editar registros clínicos con historial de cambios | Familiar | La norma pide que lo anterior quede a la vista |

## Consecuencias

- **Positivas:** la clínica reutiliza clientes, catálogo, profesionales y agenda; un error clínico nunca desaparece.
- **Negativas / costos aceptados:** cambios justificados en `platform/`: el puerto, la marca de soporte en los permisos, los dependientes
  ([ADR-0058](0058-pacientes-sin-telefono-propio.md)) y el filtro de suscriptores por módulo activo, pendiente desde M0.10.
- **Qué obliga a hacer:** cada hito actualiza la matriz de [04](../architecture/04-access-control.md) junto con su código; specs de que
  recepción y soporte reciben `403`, de que la base rechaza editar o borrar, y de que ningún evento lleva texto clínico.
  [M4.05](../milestones/F4-preparacion-pilotos/M4.05-privacidad-ley-787.md) debe impedir la anonimización de quien tiene expediente en plazo de conservación.

## Cuándo revisarla

Con las observaciones del abogado; si un tercer módulo necesita **escribir** en la agenda; o si las clínicas piden que recepción registre hallazgos al dictado.
