# Runbook: una consulta no devuelve filas (Row Level Security)

Toda tabla tenant tiene RLS habilitado. `app_user` solo ve las filas de la organización fijada en `app.organization_id`; sin ella ve **cero filas, sin error**. Escribir fuera de contexto sí falla: `new row violates row-level security policy`.

## Diagnóstico

1. **¿Hay contexto?** En la misma transacción: `SELECT current_user, current_setting('app.organization_id', true);`. Vacío o `NULL` explica las cero filas.
2. **En la consola o en un script**, envuelve en `Tenancy.with_context(organization:) { ... }`. Abre la transacción y fija el valor con alcance local; fuera de una transacción no se conserva. En `psql`: `BEGIN; SELECT set_config('app.organization_id', '<uuid>', true); ...; ROLLBACK;`.
3. **En un job:** el `organization_id` viaja en el payload; un job del sistema (`tenant: false`) recorre las organizaciones y fija el contexto de cada una.
4. **¿Es una lectura antes o a través de las organizaciones?** Solo se puede con las funciones `cross_tenant_*` ([ADR-0052](../adr/0052-lecturas-entre-organizaciones-con-funciones-security-definer.md)). No se desactiva RLS ni se conecta la aplicación como dueño.
5. **¿El contexto se pierde a mitad de camino?** Una relación perezosa que se evalúa fuera del bloque, o un `reload` o un `lock!` después de él, leen sin contexto.
6. **¿La política está donde se espera?** `SELECT row_security_active('<tabla>');` debe dar `t` como `app_user`, y `SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = '<tabla>';` debe dar `t`, `f`. Una tabla con RLS y sin política también devuelve cero filas.

**Qué no hacer:** conectar la aplicación como `app_owner`, deshabilitar RLS o crear una función que cruce organizaciones sin revisión.

## Síntomas conocidos

| Síntoma | Causa |
| --- | --- |
| Lista vacía en la consola o en un script | Falta el contexto |
| Un enlace duplicado llega como error de la base y no como validación | La validación solo ve la organización actual; decide `uq_companies_slug` |
| Una consulta con `lower()`, `LIKE` o `&&` deja de usar su índice | El operador no es *leakproof*: PostgreSQL aplica la política antes |

## Despliegue y reversión

El orden importa: el código anterior a las funciones lee cero filas con RLS activo.

1. Migraciones que crean las funciones `cross_tenant_*`, una por una: `bin/rails db:migrate:up VERSION=<v>` con `20261224210000`, `20261224210100` y `20261224210200`. No uses `db:migrate VERSION=`: si la base ya pasó esa versión, revierte hacia abajo y apagaría RLS.
2. Código nuevo en web y worker.
3. Migración que habilita RLS: `bin/rails db:migrate`.

Después, comprueba que ninguna tabla tenant quedó sin ella: `bin/rails runner 'p Database::TenantTables.names - Database::TenantTables.rls_enabled'` debe imprimir `[]`.

Para revertir, primero se revierte la migración de activación y después el código. En una base de desarrollo ya existente: `make migrate` y `docker compose restart api worker`.

## Qué no protege

**RLS no protege contra inyección SQL:** quien ejecute SQL arbitrario como `app_user` puede fijar él mismo `app.organization_id`. Contiene errores de la aplicación; contra la inyección protegen los parámetros enlazados y la revisión del código.
