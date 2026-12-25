# ADR-0052: Las lecturas entre organizaciones van por funciones SECURITY DEFINER, con RLS habilitado sin FORCE

| Campo | Valor |
| --- | --- |
| Estado | aceptada |
| Fecha | 2026-12-24 |
| Origen | M4.03: al activar RLS, los caminos que leen antes o a través de las organizaciones veían cero filas |

## Contexto

Con RLS habilitado, `app_user` solo ve las filas de la organización fijada en `app.organization_id`. Algunos caminos necesitan leer antes de saber cuál es (membresías de un usuario, clave de API, enlace público de una empresa) o a través de todas (relay del outbox, lag, listado del operador). Sin un camino privilegiado fallan en silencio: cero filas, sin error. La exigencia de 2FA se habría apagado sola.

[ADR-0005](0005-rls-preparado-activado-en-piloto.md) preveía un tercer rol de base de datos con `BYPASSRLS`.

## Decisión

1. Habilitamos RLS **sin `FORCE`** en todas las tablas tenant. El dueño (`app_owner`) queda exento y solo se conecta en las tareas de esquema.
2. Cada lectura entre organizaciones es una función `cross_tenant_*` `SECURITY DEFINER`, de `app_owner`, en SQL sin SQL dinámico, con `search_path` fijo y las tablas calificadas con su esquema. Devuelve **solo las columnas que su lector usa**.
3. La aplicación sigue conectando como `app_user`. **No existe** un rol `app_platform` ni ningún rol con `BYPASSRLS`.
4. Las purgas no leen entre organizaciones: recorren cada una en su contexto.
5. La unicidad global del enlace de una empresa la decide el índice único.
6. Quien llama a una función le pasa ids que ya autorizó. `spec/db/cross_tenant_functions_spec.rb` fija la lista aprobada de firmas, columnas y archivos que las llaman: una función o una columna nueva es una decisión nueva.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| Rol `app_platform` con `BYPASSRLS` y una segunda conexión | No hace falta una función por consulta | El proceso web tendría una credencial que ve todo; segunda conexión, secreto y `GRANT` por tabla |
| `SET LOCAL ROLE` a un rol con bypass | Una sola conexión | `app_user` tendría que ser miembro de ese rol: cualquier SQL podría asumirlo y leer todo |
| Política adicional por una variable de sesión | Sin roles ni funciones | La puede fijar el mismo rol de la aplicación; la garantía queda en manos del código |
| Funciones de un dueño `NOLOGIN` con `BYPASSRLS` | Permitiría `FORCE` | Crear el rol exige privilegios que la base gestionada puede no dar, y añade un rol que mantener |

## Consecuencias

- **Positivas:** lo que se puede leer entre organizaciones es una lista corta, revisable y probada; la aplicación no tiene ninguna credencial que ignore RLS.
- **Negativas / costos aceptados:**
  - Las tareas que se conectan como `app_owner` no están limitadas por RLS.
  - PostgreSQL no usa como condición de índice un operador o función que no sea *leakproof*. La búsqueda de clientes por prefijo deja de usar `idx_customers_company_name_prefix` (ver las notas de cierre de [M4.03](../milestones/F4-preparacion-pilotos/M4.03-activacion-rls.md)).
  - **RLS no protege contra inyección SQL:** el rol de la aplicación fija él mismo la variable.
  - El código anterior a las funciones lee cero filas con RLS activo: se despliegan antes que la migración de activación ([runbook](../playbooks/rls-no-devuelve-filas.md)).
- **Qué obliga a hacer:** suite de bypass, guardianes del rol y de las tablas tenant, y el spec de las funciones.

## Cuándo revisarla

Pasar a `FORCE` convendría si algo de la aplicación llegara a ejecutarse como dueño de las tablas, o si una auditoría o un cliente exigieran que ni las tareas de operación lean sin contexto. Entonces las funciones necesitan un dueño propio con `BYPASSRLS`.
