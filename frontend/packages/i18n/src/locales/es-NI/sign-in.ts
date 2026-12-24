export const signIn = {
  code: {
    title: "Escriba su código",
    intro: "Abra su aplicación de autenticación y escriba el código de 6 dígitos de Ceiba.",
    group: "Código de 6 dígitos",
    digit: "Dígito {{position}}",
    incomplete: "Escriba los 6 dígitos",
    submit: "Verificar y entrar",
    useBackup: "No tengo el teléfono: usar un código de respaldo",
    otherAccount: "Entrar con otra cuenta",
  },
  backup: {
    title: "Use un código de respaldo",
    intro: "Escriba uno de los 8 códigos que guardó al activar la verificación en dos pasos.",
    label: "Código de respaldo",
    placeholder: "xxxxx-xxxxx",
    help: "Cada código sirve una sola vez.",
    required: "Escriba un código de respaldo",
    invalid: "Ese código no es correcto o ya se usó.",
    useCode: "Usar el código de la aplicación",
    noCodesTitle: "¿Tampoco tiene los códigos?",
    noCodes:
      "Escriba al equipo de Ceiba. Confirmaremos su identidad antes de devolverle el acceso.",
  },
  setup: {
    eyebrow: "Un paso más antes de entrar",
    title: "Proteja su cuenta con un segundo paso",
    intro:
      "Como administrador ve los datos de todos los clientes, así que además de la contraseña le pediremos un código de su teléfono al entrar. Se configura una sola vez.",
    submit: "Activar",
    leave: "Salir y hacerlo después",
  },
  reset: {
    ask: {
      title: "Restablezca su contraseña",
      intro:
        "Escriba el correo con el que entra al panel y le enviaremos un enlace para crear una nueva.",
      email: "Correo electrónico",
      emailInvalid: "Revise el correo: debe tener la forma nombre@dominio.com",
      submit: "Enviar el enlace",
    },
    sent: {
      title: "Revise su correo",
      bodyStart: "Si hay una cuenta con",
      bodyEnd: ", le llegará un enlace en unos minutos. Sirve una sola vez y dura 1 hora.",
      hint: "¿No le llega? Revise la carpeta de correo no deseado y que el correo esté bien escrito.",
      again: "Probar con otro correo",
    },
    fresh: {
      title: "Cree una contraseña nueva",
      intro: "Es para su cuenta {{email}}.",
      label: "Contraseña nueva",
      closes: "Al guardarla cerraremos su sesión en todos los dispositivos.",
      submit: "Guardar la contraseña",
    },
    done: {
      title: "Su contraseña cambió",
      body: "Cerramos su sesión en todos los dispositivos. Entre de nuevo con la contraseña nueva; si usa la verificación en dos pasos, le pediremos también su código.",
      signIn: "Iniciar sesión",
    },
    unusable: {
      title: "Este enlace ya no sirve",
      body: "Los enlaces duran 1 hora y funcionan una sola vez. Si pidió más de uno, use el del correo más reciente.",
      another: "Pedir otro enlace",
    },
    back: "Volver a iniciar sesión",
  },
} as const;
