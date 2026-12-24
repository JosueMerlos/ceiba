export const invitation = {
  title: "{{name}}, lo invitaron a {{organization}}",
  intro: "Cree su contraseña para entrar al panel donde se maneja la agenda del negocio.",
  existingIntro: "Ya tiene una cuenta de Ceiba. Ingrese para aceptar.",
  role: "Su rol",
  place: "Dónde",
  wholeOrganization: "Toda la organización",
  invitedBy: "Lo invitó",
  ceibaTeam: "El equipo de Ceiba",
  expires: "Vence",
  email: "Correo electrónico",
  password: "Contraseña",
  passwordMissing_one:
    "Use al menos 12 caracteres. Le falta {{count}}. Una frase corta es fácil de recordar.",
  passwordMissing_other:
    "Use al menos 12 caracteres. Le faltan {{count}}. Una frase corta es fácil de recordar.",
  passwordOk: "Bien: tiene {{length}} caracteres.",
  showPassword: "Mostrar contraseña",
  hidePassword: "Ocultar contraseña",
  fullName: "Su nombre",
  fullNameRequired: "Escriba su nombre",
  passwordRequired: "Escriba su contraseña",
  acceptStart: "Leí y acepto el",
  noticeLink: "aviso de privacidad de Ceiba",
  acceptEnd: ", que explica qué datos guardamos de usted y para qué.",
  acceptRequired: "Acepte el aviso de privacidad para continuar",
  create: "Crear mi cuenta",
  signIn: "Ingresar",
  join: "Aceptar la invitación",
  otherSession:
    "Esta invitación es para {{email}} y usted ingresó con otra cuenta. Cierre sesión para continuar.",
  logout: "Cerrar sesión",
  // Provisional wording, awaiting review. It lives only here so that it can change without touching code.
  privacyNotice: {
    title: "Aviso de privacidad (provisional)",
    body: "Ceiba guarda su nombre, su correo y su actividad en el panel para que pueda entrar y para que el negocio sepa quién hizo cada cambio. Puede pedir a quien lo invitó que corrija sus datos o que retire su acceso.",
  },
  totp: {
    step: "Último paso",
    title: "Proteja su cuenta con un segundo paso",
    intro:
      "Como dueño ve los datos de todos sus clientes, así que además de la contraseña le pediremos un código de su teléfono al entrar.",
    adminIntro:
      "Como administrador ve los datos de todos los clientes, así que además de la contraseña le pediremos un código de su teléfono al entrar.",
    enabledIntro:
      "Escriba un código de su aplicación para aceptar la invitación. Si acaba de usar un código para entrar, espere a que la aplicación muestre el siguiente.",
    qr: "Código QR para su aplicación de autenticación",
    scan: "1. Escanee el código con Google Authenticator, Microsoft Authenticator u otra aplicación similar.",
    manual: "O escriba la clave:",
    code: "Código de 6 dígitos",
    anyCode: "Código de la aplicación o uno de respaldo",
    codeStep: "2. Escriba el código de 6 dígitos",
    codePlaceholder: "000 000",
    codeIncomplete: "Escriba los 6 dígitos",
    codesAfter_one:
      "Después le mostraremos {{count}} código de respaldo para guardar, por si pierde el teléfono.",
    codesAfter_other:
      "Después le mostraremos {{count}} códigos de respaldo para guardar, por si pierde el teléfono.",
    savedTitle_one: "Guarde su {{count}} código de respaldo",
    savedTitle_other: "Guarde sus {{count}} códigos de respaldo",
    savedIntro:
      "La verificación en dos pasos ya está activa. Estos códigos le sirven si pierde el teléfono: cada uno funciona una sola vez y no se vuelven a mostrar.",
    saved: "Guardé mis códigos en un lugar seguro",
    enter: "Entrar al panel",
    download: "Descargar",
    copy: "Copiar",
    fileName: "codigos-de-respaldo-ceiba.txt",
    copied: "Códigos copiados",
    copyFailed: "No se pudieron copiar. Descárguelos.",
    submit: "Activar y entrar al panel",
  },
  problem: {
    expired: {
      title: "Esta invitación venció",
      body: "Los enlaces duran 7 días. Pida a quien lo invitó que se la reenvíe.",
    },
    revoked: {
      title: "Esta invitación ya no es válida",
      body: "La cancelaron o enviaron una más reciente. Revise si tiene un correo más nuevo de Ceiba, o pregunte directamente en el negocio.",
    },
    accepted: { title: "Esta invitación ya se usó", body: "Ingrese con su correo y contraseña." },
    notFound: {
      title: "No encontramos esa invitación",
      body: "Revise que el enlace esté completo.",
    },
    suspended: {
      title: "Organización suspendida",
      body: "No se puede aceptar por ahora. Contacte a quien lo invitó.",
    },
    ownerExists: {
      title: "La organización ya tiene dueño",
      body: "Pregunte a quien lo invitó qué acceso necesita.",
    },
  },
  goToLogin: "Ir a iniciar sesión",
  byMistake:
    "¿Recibió esto por error? Puede ignorar el correo; nadie entra sin crear la contraseña.",
} as const;
