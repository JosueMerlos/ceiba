# Playbook: WhatsApp (Meta Cloud API) y recordatorios

> Referencias: [14 — Notificaciones](../architecture/14-notifications.md), [06 §Escáneres](../architecture/06-events-and-jobs.md),
> [11 §Webhooks](../architecture/11-security.md#webhooks-de-whatsapp), [ADR-0046](../adr/0046-recordatorios-por-escaner-y-whatsapp-enrutado-por-huella.md).

## 1. Configuración

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `WHATSAPP_MODE` | `sandbox` (solo registra en el log) o `live` (envía a Meta) | `sandbox` fuera de producción, `live` en producción |
| `WHATSAPP_PHONE_NUMBER_ID` | Id del número emisor en Meta | obligatorio en `live` |
| `WHATSAPP_ACCESS_TOKEN` | Token de sistema de Meta | obligatorio en `live` |
| `WHATSAPP_APP_SECRET` | Verifica la firma de cada `POST` del webhook | obligatorio en producción; valor de desarrollo fuera |
| `WHATSAPP_VERIFY_TOKEN` | Responde la verificación (`GET`) de la suscripción | obligatorio en producción; valor de desarrollo fuera |
| `WHATSAPP_API_VERSION` | Versión de la Graph API, fijada | `v26.0` |
| `WHATSAPP_TEMPLATE_LANGUAGE` | Idioma de las plantillas aprobadas | `es` |
| `WHATSAPP_REMINDER_CONFIRM_BUTTON` | `true` usa la plantilla del recordatorio con el botón «Confirmo mi asistencia» | `false` |
| `WHATSAPP_MANAGE_LINK_BUTTON` | `true` usa las plantillas `*_enlace`, con el botón de URL «Ver o cambiar mi cita» (sección 2) | `false` |
| `RATE_LIMIT_WHATSAPP_WEBHOOK` | Límite del webhook por IP y minuto | `600` |

Los secretos van en los secretos del despliegue (Kamal), nunca en el repositorio. La huella del teléfono de las rutas usa
una clave derivada de `secret_key_base`: no hay un secreto aparte.

## 2. Plantillas para someter a Meta

Categoría «Utilidad», idioma `es`. Los textos son los del tablero RP-WhatsApp; el orden de los parámetros es el que envía
`Notifications::WhatsappTemplates`.

**`ceiba_cita_reservada`** (confirmación de la reserva pública)

```
Su cita quedó reservada
Hola, {{1}}. Le esperamos en {{2}}:
{{3}}
{{4}}
Con {{5}} · {{6}}
```

Ejemplo: Mariela · Estética Rosa · Jueves 10 de diciembre, 10:15 a. m. · Corte de dama + Tinte completo · Rosa Martínez ·
Sucursal Centro.

**`ceiba_recordatorio`** (sin botones) y **`ceiba_recordatorio_confirmar`** (botón de respuesta rápida «Confirmo mi
asistencia», con payload `confirm_attendance`)

```
Recordatorio de su cita
*{{1}}* {{2}} tiene su cita en {{3}}, {{4}}, con {{5}}.
Responda BAJA si no desea más recordatorios.
```

Ejemplo: Mañana · jueves 10 de diciembre a las 10:15 a. m. · Estética Rosa · Sucursal Centro · Rosa Martínez.

El agradecimiento al botón («¡Gracias, X! Su asistencia quedó confirmada. Le esperamos mañana.») es texto libre: Meta lo
admite sin plantilla porque va dentro de las 24 h siguientes a la respuesta del cliente.

### Versiones con el enlace a «Mi cita» (M3.04)

Mismo cuerpo y mismos parámetros que la plantilla de la que salen, más un **botón de URL dinámica** «Ver o cambiar mi
cita» con la URL `https://<dominio público>/{{1}}`, donde `<dominio público>` es el de `PUBLIC_BASE_URL` del entorno
(una plantilla por dominio: Meta fija la parte estática). El sufijo que envía Ceiba es `c/<slug>/manage/<token>`.

| Plantilla nueva | Sale de | Botones |
| --- | --- | --- |
| `ceiba_cita_reservada_enlace` | `ceiba_cita_reservada` | URL «Ver o cambiar mi cita» |
| `ceiba_recordatorio_enlace` | `ceiba_recordatorio` | URL «Ver o cambiar mi cita» |
| `ceiba_recordatorio_confirmar_enlace` | `ceiba_recordatorio_confirmar` | respuesta rápida «Confirmo mi asistencia» (payload `confirm_attendance`) **y después** URL «Ver o cambiar mi cita» |

Ejemplo de sufijo: `c/estetica-rosa/manage/Q2xhc2UtZGUtZWplbXBsby1kZS00My1jYXJhY3RlcmVz`.

**Orden de activación** (tarea externa, a cargo del desarrollador):

1. Someter las tres plantillas en Meta Business Manager y esperar la aprobación de **las tres**.
2. Con las tres aprobadas, poner `WHATSAPP_MANAGE_LINK_BUTTON=true` en los secretos del despliegue y redesplegar.
3. Verificar en staging (sección 6) que la confirmación y un recordatorio llegan con el botón y que abre «Mi cita».

Mientras la variable esté en `false` se usan las plantillas de siempre: el enlace sigue llegando por correo y el texto
de WhatsApp no cambia. Encenderla antes de la aprobación hace que Meta rechace cada envío (plantilla inexistente).

## 3. Conectar el webhook

1. En la app de Meta, **WhatsApp → Configuración → Webhook**: URL de devolución `https://<host>/api/webhooks/whatsapp` y
   el valor de `WHATSAPP_VERIFY_TOKEN`. Meta hace un `GET` y espera el eco de `hub.challenge`.
2. Suscribir el campo **`messages`** (trae los mensajes entrantes y los estados `sent`/`delivered`/`read`/`failed`).
3. Comprobar en el log que los `POST` responden 200. Un `whatsapp.webhook.signature_invalid` significa que
   `WHATSAPP_APP_SECRET` no es el de esa app.

Prueba local con el secreto de desarrollo (nunca uno real):

```bash
body='{"entry":[]}'
sig=$(printf %s "$body" | openssl dgst -sha256 -hmac "ceiba-dev-whatsapp-app-secret" | cut -d' ' -f2)
curl -i -X POST http://localhost:8091/api/webhooks/whatsapp -H 'Content-Type: application/json' \
  -H "X-Hub-Signature-256: sha256=$sig" -d "$body"     # => 200
```

## 4. Incidentes

### Meta rechaza o pausa una plantilla

- **Síntoma:** las entregas de WhatsApp quedan `failed` con `error_code` `whatsapp_<código>` (p. ej. `whatsapp_132001`,
  plantilla inexistente o no aprobada; `whatsapp_132015`, pausada por calidad).
- **Efecto:** el recordatorio NO pasa solo al correo: el canal se eligió al pedirlo (el primero con consentimiento). La
  confirmación sí sale también por correo si el visitante lo escribió.
- **Qué hacer:**
  1. Revisar en el administrador de Meta el motivo del rechazo; corregir el texto y volver a someterla con el mismo nombre.
  2. Mientras tanto, si el rechazo se prolonga, `WHATSAPP_MODE=sandbox` en producción detiene los envíos a Meta (quedan en
     el log). Los recordatorios por correo siguen saliendo para quien no tiene consentimiento de WhatsApp.
  3. Consulta de las entregas afectadas, desde la consola en el tenant de cada organización:
     `Notifications::Delivery.where(channel: "whatsapp", status: "failed").where("error_code LIKE 'whatsapp_%'").group(:error_code).count`.

### La API de Meta se cae o limita (5xx, 429, `130429`)

- Los errores transitorios se reintentan con el backoff de Sidekiq. La guarda vuelve a mirar la cita en cada intento: si
  ya empezó o se canceló, la entrega queda `skipped_obsolete` en vez de enviarse tarde.
- Si se agotan los reintentos, la entrega queda `failed` / `retries_exhausted`.
- Vigilar la cola `notifications` en Sidekiq; si crece sin parar, `WHATSAPP_MODE=sandbox` corta los envíos.

### Sidekiq estuvo caído

- **Sin recuperación:** el escáner no repone las ventanas perdidas. Las citas cuya ventana de 24 h o 2 h pasó mientras
  Sidekiq no corría no reciben ese recordatorio (uno tardío vale menos que ninguno). El siguiente tipo sí sale.

### Un cliente dice que respondió BAJA y le siguen llegando

1. Buscar, en el tenant de su empresa, su consentimiento de WhatsApp (`Notifications::Consent.history`): debe estar
   retirado con `revoke_source = whatsapp_reply`.
2. Si no lo está, comprobar que el webhook recibe mensajes (paso 3 de la sección 3) y que el texto era exactamente «BAJA» o
   «STOP» (otras frases no cuentan).
3. Un BAJA a un número que ninguna empresa le escribió en los últimos 60 días no revoca nada: retirarlo desde el panel.
4. Solo se revoca al cliente cuyo teléfono actual es el que escribió: si el personal cambió su teléfono, o si otro cliente
   de la empresa comparte ese número y no recibió el mensaje, retirarlo desde el panel.

## 5. Rotar secretos

- **Token de acceso:** generar uno nuevo de usuario de sistema en Meta, actualizar `WHATSAPP_ACCESS_TOKEN` y redesplegar;
  revocar el anterior.
- **App secret:** al regenerarlo en Meta, los `POST` firmados con el anterior responden 401 hasta el redespliegue con el
  nuevo `WHATSAPP_APP_SECRET`. Meta reintenta los webhooks fallidos: hacerlo en una ventana tranquila.
- **Verify token:** solo se usa al (re)verificar la suscripción; cambiarlo en ambos lados y volver a verificar.
- **`secret_key_base`:** rotarlo deja sin enrutar los BAJA sin cita a mensajes enviados antes de la rotación (hasta 60
  días). Los estados y el botón no se ven afectados.

## 6. Prueba real en staging (criterio 8 de M3.03)

Pendiente manual: requiere la cuenta de Meta Business verificada, el número de prueba y las plantillas aprobadas.

1. En staging: `WHATSAPP_MODE=live`, `WHATSAPP_PHONE_NUMBER_ID` y `WHATSAPP_ACCESS_TOKEN` del número de prueba, y
   `WHATSAPP_APP_SECRET` / `WHATSAPP_VERIFY_TOKEN` de la app. Registrar el teléfono de prueba como destinatario en Meta.
2. Conectar el webhook (sección 3).
3. Crear en una empresa de staging un cliente con ese teléfono y su consentimiento de recordatorios por WhatsApp
   (`staff_entry`), y una cita para dentro de 24 h y 2-3 min.
4. Esperar la siguiente corrida del escáner (cada 5 min): debe aparecer una entrega `appointment_reminder` por WhatsApp
   `sent` con `provider_message_id`, y llegar el mensaje al teléfono.
5. Ver llegar los estados: la entrega gana `delivered_at` y, al abrirlo, `read_at`.
6. Con `WHATSAPP_REMINDER_CONFIRM_BUTTON=true`, pulsar «Confirmo mi asistencia»: la cita pasa a `confirmed` y llega el
   agradecimiento. Responder «BAJA»: el consentimiento queda retirado con `source = whatsapp_reply`.
7. Evidencia (capturas del teléfono, ids de las entregas y líneas del log) en las notas de cierre de M3.03.

## 7. Correo en producción

El correo de los recordatorios y confirmaciones sale por el SMTP de la plataforma; su configuración de producción
(proveedor, SPF, DKIM y DMARC del dominio de envío) se hace en M4.04. En desarrollo el correo llega a Mailpit.
