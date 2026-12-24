# Playbook: dar de alta una organización (onboarding asistido)

> En el MVP no hay auto-registro público: el alta la hace un **operador de plataforma** desde el back-office (`admin.<dominio>`, [M4.01a2](../milestones/F4-preparacion-pilotos/M4.01a2-organizaciones-soporte-y-auditoria.md); el dueño por invitación llega con [M4.01b](../milestones/F4-preparacion-pilotos/M4.01b-invitaciones-usuarios-y-propiedad.md)), o desde la consola mientras no existan. Ambos caminos usan **el mismo** servicio: `Tenancy::ProvisionOrganization`. Decisiones: [ADR-0049](../adr/0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md) y [ADR-0050](../adr/0050-back-office-como-app-aparte-en-su-propio-subdominio.md).
> Referencias: [03](../architecture/03-multi-tenancy.md), [04](../architecture/04-access-control.md), [05](../architecture/05-module-system.md), [13](../architecture/13-privacy-ley-787.md).

## 0. Antes del alta (comercial y legal)

- [ ] Acuerdo firmado: términos de servicio + **acuerdo de tratamiento de datos** (la empresa es responsable y la plataforma, encargada).
- [ ] Piloto: acuerdo de 3 meses gratis con el compromiso de uso diario y de compartir métricas.
- [ ] Recopilar: nombre legal, nombre comercial, empresas (giro, moneda NIO/USD), sucursales (dirección, teléfono, horarios), slug deseado, correo del dueño.

## 1. Provisión

**Operadores:** se dan de alta por consola con `Backoffice::CreateStaff` (no hay UI ni seed en producción o staging); el
primer login obliga a activar el 2FA.

```sh
docker compose exec -e STAFF_EMAIL=persona@ejemplo.com -e STAFF_NAME="Nombre Apellido" api bin/rails backoffice:create_staff
```

La contraseña (mínimo 12 caracteres) se pide por consola y no se muestra.

**Desde el back-office (camino normal):** el operador entra a `admin.<dominio>` con su contraseña y su 2FA, abre
*Organizaciones → Dar de alta* y completa el alta guiada: Organización, Empresa (con el enlace de reserva, que se valida
contra los ocupados), Sucursal, Dueño (nombre y correo) y Revisar. «Crear organización y enviar invitación» hace todo en una
transacción; el operador nunca ve ni escribe la contraseña del dueño.

**Desde la consola** (equivalente, mientras el back-office no exista o para soporte):

```ruby
Tenancy::ProvisionOrganization.call(
  organization: { name: "Grupo Salud & Estilo", legal_name: "…" },
  company:      { name: "Clínica Dental Sonrisa", slug: "sonrisa", business_type: "dental", currency: "USD" },
  branch:       { name: "Managua Centro", time_zone: "America/Managua" },
  extras:       { owner_invitation: { email: "dueno@ejemplo.com", full_name: "…",
                                      operator_id: Backoffice::Staff.find_by!(email: "persona@ejemplo.com").id } }
)
```

`extras: { owner: }` (dueño con contraseña, sin invitación) queda para los seeds y las pruebas.

Esto, en una transacción y mediante hooks:

| Paso | Pack | Resultado |
| --- | --- | --- |
| Crear organización, empresa y sucursal | `tenancy` | Estructura mínima |
| Crear la invitación `org_owner` de `extras[:owner_invitation]` (M4.01b). La organización queda **sin dueño** hasta que la invitación se acepta; con `extras[:owner]` (consola, seeds) se crea el membership directamente | `access` | Invitación pendiente (o dueño con su rol) |
| Activar los módulos por defecto del plan | `modules` | `appointments` activo con settings por defecto |
| Sembrar plantillas de notificación | `notifications` | Recordatorios listos (se envían solo con consentimiento) |
| Enviar la invitación al dueño, después del commit | `access` (`Access::InvitationMailer`) | Correo con enlace (7 días) |
| Auditar | `audit` | Registro del alta con el operador como actor |

- [ ] Verificar en el back-office que la organización aparece con su empresa, su sucursal, el módulo de citas activo y la invitación del dueño «pendiente».
- [ ] Si la invitación vence (7 días) o el correo se escribió mal: *Organización → Dueño → Reenviar invitación* (el enlace anterior deja de servir) o *Revocar*. No hay forma de que el dueño pida el reenvío por su cuenta.
- [ ] **Si se revocó** (o la organización quedó sin dueño ni invitación), el back-office no permite crear otra: se hace por
  consola. El id de la organización está en la dirección de su ficha (`/organizaciones/<id>`).

  ```sh
  docker compose exec api bin/rails runner '
    Access::OwnerInvitations.invite(
      organization: Tenancy::Directory.organization!("<id de la organización>"),
      email: "dueno@ejemplo.com", full_name: "Nombre Apellido",
      operator_id: Backoffice::Staff.find_by!(email: "persona@ejemplo.com").id
    )
  '
  ```

## 2. Primer acceso del dueño

- [ ] El dueño abre el enlace (`/invitacion/<token>`), define su contraseña (12+ caracteres), acepta el aviso de privacidad de la plataforma y **activa la verificación en dos pasos** (obligatoria para `org_owner`): escanea el QR y guarda sus 8 códigos de respaldo.
- [ ] Si ya tenía cuenta en Ceiba (por ejemplo, de otra organización), inicia sesión y acepta: no crea otra contraseña.
- [ ] En el back-office, la invitación pasa a «aceptada» y el dueño es el único `org_owner` de la organización.
- [ ] Si el dueño necesita ayuda con sus datos, el operador entra **como soporte** (*Organización → Entrar como soporte*, que abre el panel en otra pestaña): motivo, 30 min, 1 h o 4 h, solo lectura, teléfonos y correos de clientes enmascarados; cada pantalla queda registrada.

## 3. Configuración inicial (con acompañamiento)

- [ ] Empresas y sucursales adicionales (si es un grupo).
- [ ] Branding: logo, colores (con la validación de contraste).
- [ ] Horarios de atención por sucursal.
- [ ] Catálogo de servicios (o **importación CSV**, M2.03: *Clientes → Importar desde CSV*). Plantillas: [clientes](../../frontend/apps/panel/public/import-templates/clientes.csv), [servicios](../../frontend/apps/panel/public/import-templates/servicios.csv) y [profesionales](../../frontend/apps/panel/public/import-templates/profesionales.csv) (también descargables desde la pantalla). Ver [ADR-0042](../adr/0042-importacion-csv.md).
- [ ] Profesionales y recursos; asignación a sucursales; horarios.
- [ ] Clientes existentes por CSV, **sin** consentimiento salvo evidencia: no recibirán recordatorios hasta que lo otorguen.
- [ ] Invitar al staff con sus roles desde *Usuarios y roles* del panel (lo hace el dueño o quien tenga un rol de gestión en ese alcance): Gerente de sucursal, Recepción, Profesional. Cada uno recibe su invitación por correo.

## 4. Verificación antes de abrir al público

- [ ] Crear una cita de prueba desde el panel y cancelarla.
- [ ] Reservar desde `/c/<slug>` en un móvil y recibir la confirmación.
- [ ] Recordatorio de prueba recibido por WhatsApp y por correo.
- [ ] Compartir el enlace en Instagram y en el WhatsApp Business del negocio.

## 5. Seguimiento del piloto

- [ ] Llamada semanal de feedback (registrada en `docs/pilots/<org>.md`).
- [ ] Métricas (M4.06): % de no-show, % de reservas públicas, citas por día.

## Suspender y reactivar

- *Organización → Suspender*, con un motivo (queda en la auditoría de la organización). Nadie de la organización opera en el
  panel y su enlace de reserva deja de aceptar citas. No se borra nada, y las citas ya reservadas **siguen recibiendo sus
  recordatorios** ([ADR-0049](../adr/0049-back-office-en-el-panel-soporte-de-solo-lectura-e-invitaciones.md), decisión 11).
- *Reactivar* devuelve todo como estaba.

## Baja de una organización (offboarding, P3)

Exportación completa de sus datos → periodo de retención acordado → borrado por `organization_id` → certificado de borrado. Se diseña en detalle antes del primer caso real.
