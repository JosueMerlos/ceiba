# Recuperar el acceso de quien perdió su segundo factor

Para una persona del panel que perdió el teléfono **y** sus códigos de respaldo. Si conserva un código, entra con él y no
hace falta nada de esto.

## Antes de ejecutar: verificar la identidad

Quien pide esto está pidiendo que se le quite una protección. No basta con un correo ni con un mensaje.

1. Confirma la petición por un canal que la organización ya tenía registrado, no por el que te escribió.
2. Si es posible, por videollamada con la persona y su documento.
3. Si no es el dueño de la organización, pide la confirmación del dueño.
4. Anota cómo se verificó: va en el motivo.

## Ejecutar

```bash
bin/rails identity:reset_two_factor EMAIL=persona@ejemplo.com OPERATOR=tu-correo@ceiba.app \
  REASON="Perdió el teléfono; verificada por videollamada y confirmada por el dueño"
```

En local: `docker compose exec api bin/rails identity:reset_two_factor ...`.

## Qué hace

- Apaga el segundo factor y sustituye el secreto: el teléfono perdido ya no genera códigos válidos.
- Deja usados los códigos de respaldo.
- Cierra todas sus sesiones y los ingresos a medias.
- Queda en `auth_audit_events` como `auth.two_factor_reset`, con el operador y el motivo.

No cambia la contraseña. Si la persona cree que también la conocen, que la restablezca desde «¿Olvidó su contraseña?».
Si su rol exige segundo factor, lo activará de nuevo en su próximo ingreso.
