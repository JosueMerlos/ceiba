export const errors = {
  generic: "Ocurrió un problema. Intente de nuevo en unos minutos.",
  network: "No hay conexión con el servidor. Revise su internet e intente de nuevo.",
  sessionExpired: "Su sesión venció. Ingrese de nuevo para continuar.",
  conflict: "La información cambió mientras trabajaba. Se actualizó para que la revise de nuevo.",
  forbidden: {
    title: "No tiene permiso para ver esto",
    description:
      "Su rol no incluye esta sección. Si la necesita, pida acceso a quien administra su cuenta.",
  },
  notFound: {
    title: "No encontramos esta página",
    description: "La dirección no existe o su empresa no tiene activado este módulo.",
  },
  unexpected: {
    title: "Algo salió mal",
    description: "No pudimos mostrar esta pantalla. Ya quedó registrado; intente de nuevo.",
  },
  // Messages by API `code` (problem+json). The front end decides by `code`, never by the server's `message`.
  code: {
    "auth.invalid_credentials": "El correo o la contraseña no son correctos.",
    "auth.csrf_invalid":
      "La verificación de seguridad venció. Recargue la página e intente de nuevo.",
    "auth.origin_forbidden": "La solicitud no vino de la aplicación. Recargue la página.",
    "request.too_large": "Los archivos pesan demasiado en total. Elija unos más livianos.",
    "http.413": "Los archivos pesan demasiado en total. Elija unos más livianos.",
    rate_limited: "Demasiados intentos seguidos. Espere un momento e intente de nuevo.",
    "rate_limit.exceeded": "Demasiados intentos seguidos. Espere unos minutos e intente de nuevo.",
    "platform.mfa_code_invalid":
      "El código no es correcto. Revise la aplicación e intente de nuevo.",
    "platform.mfa_already_enabled":
      "La verificación en dos pasos ya está activa. Ingrese de nuevo.",
    "auth.locked": "Demasiados intentos. Espere unos minutos antes de volver a probar.",
    "auth.password_breached":
      "Esta contraseña aparece en filtraciones de otros sitios y es fácil de adivinar. Elija otra; una frase corta funciona bien.",
    "auth.totp_invalid": "El código no es correcto. Revise la aplicación e intente de nuevo.",
    "auth.password_invalid": "La contraseña no es correcta.",
    "invitation.account_exists": "Ese correo ya tiene cuenta. Ingrese para aceptar.",
    "invitation.already_pending": "Esa persona ya tiene una invitación pendiente.",
    "invitation.busy": "La invitación se está enviando. Intente de nuevo en unos segundos.",
    "invitation.email_mismatch": "Esta invitación es para otra dirección de correo.",
    "invitation.owner_exists": "La organización ya tiene dueño.",
    "membership.exists": "Esa persona ya tiene ese acceso.",
    "membership.owner_locked": "El acceso del dueño solo cambia al transferir la propiedad.",
    "ownership.name_mismatch": "El nombre no coincide con el de la organización.",
    "ownership.recipient_invalid": "Elija a otra persona del equipo.",
    "api_key.limit_reached":
      "Ya tiene 2 claves activas. Espere a que la anterior se apague o revóquela.",
    "api_key.not_rotatable": "Esta clave ya no se puede rotar. Revise la lista.",
    "auth.totp_not_enrolled":
      "Active primero la verificación en dos pasos: salga y vuelva a ingresar.",
    "access.organization_suspended": "Esta organización está suspendida. Contacte a soporte.",
    "slot.unavailable": "El horario ya no está disponible. Elija otro.",
    "appointments.slot_unavailable": "El horario ya no está disponible. Elija otro.",
    "appointments.person_unavailable":
      "Esa persona ya tiene una cita a esa hora en otra empresa. Elija otro horario.",
    "appointments.invalid_transition": "La cita cambió de estado. Revise la agenda actualizada.",
    "appointments.archive_conflict":
      "Justo entraba una reserva y no se pudo archivar. Intente de nuevo.",
  },
} as const;
