# Ceiba

Ecosistema modular y multi-tenant para negocios de servicios en Nicaragua: clínicas, salones, barberías y consultorios. El primer módulo es **Ceiba Citas**.

- Documentación (fuente única de verdad): [`docs/`](docs/README.md)
- Hoja de ruta y estado: [`docs/roadmap/`](docs/roadmap/README.md)
- Decisiones de arquitectura: [`docs/adr/`](docs/adr/README.md)
- Infraestructura y operación: [`docs/architecture/10-infrastructure.md`](docs/architecture/10-infrastructure.md)
- Planes originales (históricos, fuera del árbol): tag `historico/plans`, ver [`docs/README.md`](docs/README.md)

## Requisitos

Solo **Docker** (Engine 24+ con Compose v2.20+, o Docker Desktop) y **Git**. No hace falta Ruby, Node ni pnpm en tu máquina: todo corre en contenedores.

Para quien prefiera instalar las herramientas a mano, las versiones fijadas están en [`.tool-versions`](.tool-versions).

## Arranque

```sh
git clone <url-del-repo> ceiba && cd ceiba
make up          # equivale a: docker compose up -d --build --wait
```

El primer arranque construye las imágenes, instala las gems y los paquetes de pnpm y prepara la base de datos; no hay pasos manuales. Los siguientes arranques reutilizan los volúmenes y tardan segundos. `make up` espera a que todos los servicios estén `healthy`/`running`.

Para comprobar el entorno de punta a punta:

```sh
make smoke                       # health, ready, panel, booking, Mailpit y websockets de HMR
./infra/scripts/hmr-check.sh     # edita un componente y espera el update de HMR a través del proxy
```

## URLs

El panel y la reserva se sirven desde **un solo origen**, `http://localhost:8080` ([ADR-0013](docs/adr/0013-monorepo-y-mismo-origen.md)); el back-office, desde el suyo, `http://admin.localhost:8080` ([ADR-0050](docs/adr/0050-back-office-como-app-aparte-en-su-propio-subdominio.md)). Sin CORS y con las cookies y el CSRF comportándose igual que en producción.

El operador de desarrollo entra con `operador@plataforma.ceiba.test` / `ceiba-demo-2026` y el código de este secreto TOTP (agrégalo a tu app de autenticación): `CEIBADEMOSTAFFTOTP234567CEIBADEM`. Lo crea `db:seed`, nunca en producción. Si ya tenías el entorno, reconstruye la imagen del frontend (`make up`).

Los dueños de demo (`rosa@barberia-guegu.ceiba.test`, `luis@salud-estilo.ceiba.test`, `ana@multi-org.ceiba.test`) tienen el segundo factor activo con el secreto `CEIBADEMOOWNERTOTP234567CEIBADEM`: agrégalo a tu app de autenticación para probar acciones que piden un código, como transferir la propiedad. Tampoco se crea en producción.

| Qué | URL |
| --- | --- |
| Panel (staff) | <http://localhost:8080/> |
| Back-office (operador de plataforma) | <http://admin.localhost:8080/> |
| Reserva pública (booking) | <http://localhost:8080/c/demo> |
| API | <http://localhost:8080/api/...> |
| Liveness (sin tocar la BD) | <http://localhost:8080/api/health> |
| Readiness (PostgreSQL + Redis) | <http://localhost:8080/api/ready> |
| Mailpit (correos de desarrollo) | <http://localhost:8025> |

Servicios de `compose.yaml`: `db` (PostgreSQL 18), `redis`, `api` (Rails), `worker` (Sidekiq), `panel`, `booking` y `backoffice` (Vite), `mailpit` y `proxy` (Caddy). Solo `proxy` (8080) y `mailpit` (8025) publican puertos en el host.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `make up` / `make down` | Levanta / detiene el entorno (`down` conserva los datos) |
| `make logs` (`s=api`) | Sigue los logs, de todos los servicios o de uno |
| `make sh-api` | Shell dentro del contenedor de la API |
| `make console` | Consola de Rails |
| `make migrate` / `make rollback` / `make db-prepare` | Migra, revierte la última o prepara las bases (las tareas de esquema corren solas como `app_owner`; la app y `db:seed` como `app_user`) |
| `make db-roles` | Aplica (idempotente) los roles `app_owner`/`app_user` a un volumen de BD que ya existía |
| `make reset-db` | Recrea la base de datos desde cero (destructivo) |
| `make test` | Suite completa: backend (RSpec) y frontend (Vitest) |
| `make e2e` | E2E con Playwright sobre el entorno completo; las capturas van a la carpeta de evidencia |
| `make qa-ui` (`SPEC=…`) | Smokes de UI QA de un hito (`frontend/e2e/harness`), con la evidencia agrupada por rama |
| `make ci` | Los mismos pasos que CI, en Docker (`bin/ci`; `make ci s=backend-test` para una etapa) |
| `make smoke` | Verificación de humo a través del proxy |

La evidencia de UI (capturas, videos) se guarda fuera del repo, en `E2E_EVIDENCE_DIR`; por defecto es
`frontend/e2e/screenshots`, que no se versiona. Con `export E2E_EVIDENCE_DIR="$HOME/projects/ceiba-evidencias"` en el perfil,
todos los worktrees escriben en el mismo sitio, en una subcarpeta por rama: `M2.04` para `feat/m2.04-*`,
`error_500_endpoint_org` para `fix/error_500_endpoint_org`. Las carpetas las crea `make`; no hay que preparar nada en cada
worktree.

Cualquier otro comando se ejecuta dentro del contenedor, por ejemplo `docker compose exec api bin/rails db:migrate` o `docker compose exec panel pnpm add <paquete>`.

## Estructura

```
backend/     Rails 8 en modo API (rutas bajo /api)
frontend/    workspace pnpm: apps/panel, apps/booking, apps/backoffice, packages/config (ESLint, Prettier, tsconfig), packages/api-client (cliente TS generado desde OpenAPI)
infra/       docker/ (Dockerfiles de desarrollo), proxy/ (Caddy), scripts/ (verificación), github/ (protección de rama)
.github/     workflows de CI, Dependabot y plantilla de PR
bin/ci       los mismos pasos que CI, dentro de Docker
bin/api-generate  regenera el contrato OpenAPI y el cliente TS (tras cambiar un endpoint o serializer)
docs/        documentación: fuente única de verdad
compose.yaml entorno de desarrollo
```

## Configuración

Los valores por defecto de `compose.yaml` funcionan sin configurar nada. Para cambiar puertos o credenciales de desarrollo, define las variables (`PROXY_PORT`, `MAILPIT_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `APP_OWNER_PASSWORD`, `APP_USER_PASSWORD`) en un archivo `.env` en la raíz (ignorado por git), partiendo de [`.env.example`](.env.example): `cp .env.example .env`. Los valores por defecto son solo de desarrollo; nunca se versionan secretos reales.

`make up` pasa tu UID/GID a los Dockerfiles: los contenedores no corren como root y los archivos que crean (gems, `pnpm-lock.yaml`, migraciones) pertenecen a tu usuario. Si usas `docker compose up` directamente en Linux con un UID distinto de 1000, exporta antes `HOST_UID=$(id -u) HOST_GID=$(id -g)`.

## Solución de problemas

| Síntoma | Causa y solución |
| --- | --- |
| `port is already allocated` (8080 u 8025) | Otro proceso usa el puerto. Cambia `PROXY_PORT` / `MAILPIT_PORT` en `.env` (y abre esa URL) |
| El panel se ve sin estilos (HTML plano, logo gigante) | Vite se reinició solo tras un cambio en `vite.config.ts` (p. ej. al cambiar de rama) y el plugin de Tailwind quedó sin inicializar: sirve el CSS sin compilar. `docker compose restart panel` (o `booking`) |
| `make up` tarda mucho la primera vez | Es normal (imágenes, gems, paquetes). Los volúmenes con nombre hacen que las siguientes veces sean rápidas |
| `role "app_owner" does not exist` / la API no conecta tras actualizar | El volumen de PostgreSQL es anterior a M0.04: `initdb` solo corre con el volumen vacío. `make db-roles` (o `make up`, que lo ejecuta) crea los roles sin perder datos |
| La API no queda `healthy` | `make logs s=api`. Suele ser un error en una migración o en una gem recién añadida |
| Cambié el `Gemfile` o `package.json` | `docker compose exec api bundle install` / `docker compose exec panel pnpm install` (o reinicia el servicio: el arranque instala lo que falte) |
| Archivos con dueño `root` | Se construyó la imagen sin tu UID: `make down && make up` (reconstruye con `HOST_UID`/`HOST_GID`) |
| El HMR no refresca el navegador | Verifica que entras por `http://localhost:8080` (no por 5173/5174) y corre `./infra/scripts/hmr-check.sh` |
| Quiero empezar de cero | `docker compose down -v` borra también los volúmenes (base de datos, gems, `node_modules`) |
| El worker no arranca | Espera a que `api` esté `healthy` (instala las gems); `make logs s=worker` |
