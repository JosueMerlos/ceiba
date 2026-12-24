# ADR-0051: Las claves de API entran solo donde se declara, no reciben datos de clientes y se encuentran con una sola consulta sin tenant

| Campo | Valor |
| --- | --- |
| Estado | `aceptada` |
| Fecha | 2026-12-24 |
| Origen | M4.02b (claves de API para integraciones) |

## Contexto

Un negocio quiere conectar otro programa (su sitio web, su facturación) con su agenda sin prestar la cuenta de nadie. Una clave
es una credencial de larga vida, sin segundo factor y que se copia a sistemas que Ceiba no controla. Además, al llegar una clave
todavía no se sabe de qué organización es. [ADR-0016](0016-credenciales-por-superficie.md) fijó una credencial por superficie,
[ADR-0027](0027-control-de-acceso.md) el control de acceso, y [ADR-0041](0041-nombre-del-cliente-en-la-agenda.md) puso el nombre del
cliente en la agenda del panel.

## Decisión

- **Cerrado por defecto.** Un controlador acepta claves solo en las acciones que declara con `accepts_api_key!`. Un spec recorre
  todas las rutas del router y compara las abiertas con una lista escrita a mano: abrir una ruta es un cambio revisable.
- **Con `Authorization: Bearer` no se lee ninguna cookie**, ni siquiera si el `Bearer` está vacío o mal formado.
- **Sin datos de clientes.** La respuesta a una clave usa un serializer sin `customer_id`, `customer_name` ni `notes`, y crear una
  cita con `notes` es un `400`.
- **Una sola consulta sin filtro de organización**: buscar la clave por la huella SHA-256 de su token, en un único archivo de
  `AllowedFiles` de `Ceiba/TenantBypass`. Todo lo que sigue corre dentro de la organización de la clave.
- **El token se muestra una vez** y solo se guarda su huella. La emisión **no usa `Idempotency-Key`**: la respuesta guardada
  conservaría el token durante un día.
- **La clave es de la organización**, no de quien la creó: sigue funcionando si esa persona pierde su rol o sale del equipo, y se
  revoca a mano.
- **Crear y rotar exigen la verificación en dos pasos activa**; revocar no.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| Abrir a las claves todo lo que sus permisos autorizan | Sin lista que mantener | Una ruta nueva quedaría expuesta sin que nadie lo decida, incluidas las que muestran datos de clientes |
| Filtrar campos del cliente en el serializer del panel | Un solo serializer | Un campo nuevo saldría hacia las claves por omisión |
| Poner la organización dentro del token | Sin consulta sin tenant | Delata la organización y no evita validar la huella |
| Claves ligadas a la persona que las creó | Mueren al quitarle el acceso | Las integraciones del negocio se cortarían sin aviso al cambiar el equipo |

## Consecuencias

- **Positivas:** la superficie de una clave filtrada es pequeña, conocida y se corta al instante al revocarla.
- **Negativas / costos aceptados:** una integración no puede averiguar los ids que necesita (organización, empresa, sucursal,
  cliente, huecos libres): se los tienen que dar. Quien deja el equipo puede conservar una clave que copió, hasta que se revoque.
  Activar el segundo factor no cierra las sesiones anteriores, así que una abierta antes también puede emitir claves.
- **Qué obliga a hacer:** el spec de rutas (`spec/requests/api/api_key_routes_spec.rb`); con RLS activo (M4.03), la búsqueda por
  huella debe usar el camino privilegiado.

## Cuándo revisarla

Cuando se quiera ofrecer integraciones a terceros: hará falta que una clave descubra sus ids, documentación pública y,
probablemente, scopes de otros módulos.
