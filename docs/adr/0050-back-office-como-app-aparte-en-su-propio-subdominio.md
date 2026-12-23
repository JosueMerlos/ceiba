# ADR-0050: El back-office es una app aparte en `admin.<dominio>`, y el soporte entra al panel con un código de un solo uso

| Campo | Valor |
| --- | --- |
| Estado | aceptada (enmienda [ADR-0049](0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md), decisiones 1, 2, 4, 7, 9 y 17, y precisa [ADR-0013](0013-monorepo-y-mismo-origen.md): un origen por superficie) |
| Fecha | 2026-12-23 |
| Origen | El desarrollador pidió reanalizar la app separada antes de empezar M4.01a; aprobó la app en `admin.<dominio>` y el soporte por código de un solo uso el 2026-12-23. Se implementa en [M4.01a1](../milestones/F4-preparacion-pilotos/M4.01a1-app-de-backoffice-staff-y-2fa.md) (app, sesión y orígenes) y [M4.01a2](../milestones/F4-preparacion-pilotos/M4.01a2-organizaciones-soporte-y-auditoria.md) (soporte) |

## Contexto

- **ADR-0049 puso el back-office dentro del panel para ahorrar infraestructura.** La premisa no se sostiene: `panel` y
  `booking` son contenedores solo en desarrollo, donde cada uno corre un servidor de Vite. En producción son archivos
  estáticos. Lo que consume memoria son Rails, Sidekiq, PostgreSQL y Redis, y una app más no agrega ninguno.
- **En el mismo origen, el código separado no aísla la sesión.** Un XSS en el panel, que muestra datos escritos por los
  negocios, podría pedir el token CSRF del staff y actuar con su cookie, aunque sea `httpOnly`.
- **El modo soporte necesita el panel.** ADR-0049 montaba el `Workspace` del panel bajo `/platform/soporte`. Una app nunca
  importa archivos de otra ([08](../architecture/08-frontend.md)), y la cookie `__Host-` del staff no viaja entre subdominios.
- Nada de esto está implementado: el cambio solo toca documentos.

## Decisión

1. **App nueva `frontend/apps/backoffice`**, con su propio build y servida en `admin.<dominio>`. El panel y la reserva siguen
   en `app.<dominio>`. Las dos direcciones llegan a la misma API, en la misma imagen y el mismo servidor.
2. **Un origen por superficie.** Cada subdominio sirve sus archivos y su propio `/api`, así que sigue sin haber CORS. El proxy
   enruta por host y después por ruta:

   | Host | Ruta | Destino |
   | --- | --- | --- |
   | `app.<dominio>` | `/api/*` · `/c/*` · `/` | Rails · booking · panel |
   | `admin.<dominio>` | `/api/*`, `/sidekiq/*`, `/flipper/*` · `/` | Rails · backoffice |

3. **Cada superficie de la API acepta solo su origen:**
   - `BACKOFFICE_ORIGIN` (variable nueva) es el único origen que puede mutar en `/api/v1/platform/*`; `APP_ORIGINS` sigue
     valiendo para el resto. `config.hosts` acepta los dos. Sin `BACKOFFICE_ORIGIN` en producción, toda mutación de plataforma
     con `Origin` se rechaza (falla cerrado);
   - `/api/v1/platform/*`, `/sidekiq` y `/flipper` existen solo en el host del back-office; en otro host responden el 404
     uniforme;
   - el host es defensa en profundidad: la barrera sigue siendo la sesión completa de staff.
   - `app.` y `admin.` son el mismo *site* para el navegador, así que `SameSite=Lax` **no** protege a uno del otro. Lo hacen
     la validación de `Origin` y el token CSRF.
4. **La cookie del staff vive solo en `admin.<dominio>`** (`__Host-`, sin `Domain`). El panel nunca la recibe.
5. **El soporte entra al panel con un código de un solo uso:**
   1. el operador crea el grant en el back-office (motivo y duración, como en ADR-0049);
   2. `POST /api/v1/platform/support_grants/:id/handoff` devuelve un código de 256 bits. Vale 60 s, sirve una vez y la BD guarda
      solo su digest;
   3. el back-office abre `app.<dominio>/soporte#<código>`. Va en el fragmento para que no llegue a los logs ni al `Referer`, y
      el panel lo borra de la barra al leerlo;
   4. `POST /api/v1/support/session` canjea el código por la cookie `ceiba_support_session` (`__Host-` en producción). Un código
      usado, vencido o inventado responde el mismo 404.
6. **La sesión de soporte puede menos que la del staff:** un grant, una organización, solo lectura y nunca más allá del
   vencimiento del grant.
   - `Api::Authentication` arma el `StaffSupport` con esa cookie **y** el header `X-Ceiba-Support-Grant`, que el panel envía
     solo bajo `/soporte/:grantId/*`. Así no se mezcla con una sesión normal del panel en el mismo navegador. El header sin la
     cookie, o con otro grant, no autoriza nada.
   - Deja de servir si el grant se revoca, si el operador se desactiva o si cierra su sesión del back-office. La inactividad
     de esa sesión no la corta: el límite es el del grant.
   - Hay una por navegador: entrar a otro soporte reemplaza la anterior.
7. **Dos únicas escrituras con la sesión de soporte,** ambas en `/api/v1/support/*`, con su CSRF y auditadas:
   - `DELETE /api/v1/support/session` («Salir del soporte») revoca la sesión y el grant;
   - `POST /api/v1/support/customers/:customer_id/contact` revela el contacto de un cliente. Audita primero y lee después, como
     decía ADR-0049. Cambia de ruta porque el panel ya no tiene la cookie del staff.

   Cualquier otra escritura responde `403 platform.support_read_only`.
8. **Tabla global `platform_support_sessions`** (`grant_id`, `platform_session_id`, `code_digest` único, `code_expires_at`,
   `redeemed_at`, `token_digest` único, `revoked_at`). La organización sale del grant, así que no lleva `organization_id` ni
   necesita exención en el guardián.
9. **Lo compartido se mueve a `packages/`, no se copia.** Cuando el back-office necesita un componente o un helper que hoy vive
   en `apps/panel/src/platform`, pasa a un paquete y el panel lo importa desde ahí.
10. **Desarrollo y E2E:** un servicio `backoffice` más en Compose y el proxy en `http://admin.localhost:8080`. Los navegadores
    basados en Chromium y Firefox resuelven `*.localhost` sin tocar `/etc/hosts`.
11. **Cloudflare Access delante de `admin.<dominio>`** es una segunda barrera recomendada para producción (M4.04). No reemplaza
    la contraseña ni el 2FA, y la app no depende de él.

Lo demás de ADR-0049 sigue vigente: `PlatformStaff`, 2FA, el 404 uniforme, los permisos sintéticos, la lectura sin bypass de
RLS, la PII enmascarada, la auditoría, la suspensión, las invitaciones y el dueño único.

## Alternativas consideradas

| Opción | A favor | En contra |
| --- | --- | --- |
| Dentro del panel (ADR-0049) | Menos código al inicio; el soporte reutiliza el `Workspace` directo | Comparte origen con el panel; no ahorra servidores |
| App aparte en `app.<dominio>/platform` | Sin subdominio; el soporte usa la misma cookie | Separa el código pero no el origen: el riesgo del XSS queda igual |
| Cookie del staff con `Domain=<dominio>` | El soporte no necesita código | Pierde `__Host-` y entrega al panel la sesión completa del operador |
| Vistas de soporte propias en el back-office | Sin traspaso entre apps | Duplica pantallas del panel; el operador no ve lo mismo que el negocio |
| API de plataforma en otro proceso | Aislamiento total | Un servicio más que pagar y desplegar, sin un riesgo que lo pida hoy |

## Consecuencias

- **Positivas:**
  - Un XSS en el panel no alcanza la sesión del operador; a lo sumo, una sesión de soporte de solo lectura y con vencimiento.
  - `admin.<dominio>` se puede proteger, bloquear o mover sin tocar a los negocios.
  - No suma servidores ni procesos: una carpeta de estáticos, una regla en el proxy y un registro DNS.
- **Negativas / costos aceptados:**
  - Shell, router, tests y build propios, y mover componentes del panel a `packages/`.
  - Una tabla, tres endpoints y una cookie más para el traspaso del soporte.
  - Un servicio de Vite más en desarrollo (unos 200–300 MiB).
- **Qué obliga a hacer:**
  - Specs de host y de `Origin`: `app.` no puede usar la API de plataforma ni al revés.
  - Specs del código: un solo uso (con dos canjes simultáneos), 60 s y sin el valor en logs ni en la BD.
  - Specs de que la cookie de soporte no sirve para `/api/v1/platform/*` ni para otra organización.
  - `backoffice` en `ci-bundle`, `smoke.sh`, el E2E y la validación de versiones.

## Cuándo revisarla

- Si el equipo de plataforma crece y necesita desplegar el back-office a otro ritmo que la API.
- Si una empresa usa su propio dominio (P3): el soporte debe abrir siempre `app.<dominio>`.
