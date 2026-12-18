export const branding = {
  section: "Configuración",
  title: "Marca",
  description: "Así se ve su empresa en la reserva en línea, los correos y el panel.",
  edit: "Editar la marca",
  preview: {
    title: "Vista previa de la reserva",
    logoAlt: "Logo de {{name}}",
    fallbackTagline: "Su lema aparecerá aquí",
    heading: "¿Qué se quiere hacer?",
    chosenService: "Corte clásico",
    otherService: "Corte y barba",
    serviceMeta: "{{duration}} · {{price}}",
    badge: "Nuevo",
    privacy: "Ver aviso de privacidad",
    cta: "Continuar",
  },
  style: {
    legend: "Estilo",
    hint: "Empiece con un estilo sugerido y ajústelo si quiere. Si cambia un color o la fuente, pasa a «Personalizado».",
    sample: "Aa",
    presets: {
      bosque: { name: "Bosque", description: "Sobrio y natural. Barberías, spas." },
      ciruela: { name: "Ciruela", description: "Elegante y cálido. Salones, uñas, estética." },
      marino: { name: "Marino", description: "Claro y cercano. Clínicas, fisioterapia." },
      custom: { name: "Personalizado", description: "Sus propios colores y fuente." },
    },
  },
  company: {
    title: "Empresa",
    brandName: "Nombre comercial",
    tagline: "Lema",
    optional: "(opcional)",
  },
  colors: {
    title: "Colores",
    hint: "Deje un color vacío para usar el de Ceiba.",
    picker: "Selector de {{name}}",
    primaryColor: {
      name: "Principal",
      label: "Color principal",
      hint: "Botones y enlaces. Texto blanco encima.",
    },
    secondaryColor: {
      name: "Secundario",
      label: "Color secundario",
      hint: "Fondos suaves y lo elegido.",
    },
    accentColor: { name: "Acento", label: "Color de acento", hint: "Etiquetas y detalles." },
  },
  fonts: {
    title: "Fuente",
    figtree: { name: "Figtree", description: "Moderna, la de Ceiba" },
    lora: { name: "Lora", description: "Con serifas, clásica" },
    nunito: { name: "Nunito", description: "Redondeada, amable" },
  },
  files: {
    logo: {
      name: "Logo",
      hint: "PNG, JPG o WebP cuadrado, de hasta 2 MB. Sin logo se usan sus iniciales.",
    },
    banner: {
      name: "Banner",
      hint: "PNG, JPG o WebP, de hasta 5 MB. Se recorta en formato panorámico.",
    },
    favicon: {
      name: "Ícono de pestaña",
      hint: "PNG, JPG o WebP cuadrado, de hasta 200 KB.",
    },
    choose: "Subir {{name}}",
    replace: "Cambiar {{name}}",
    remove: "Quitar {{name}}",
    previewAlt: "Vista previa de {{name}}",
  },
  notices: {
    lightText: "El texto blanco se lee bien sobre el color principal.",
    darkText: "Con el {{role}} el texto se mostrará oscuro para que se lea.",
    unreadable:
      "El {{role}} no permite un texto legible encima: se usará el de la plataforma. Elija un tono más claro u oscuro.",
    ringFallback:
      "El borde de foco usará el verde de Ceiba porque ese color casi no se distingue del fondo.",
    roles: {
      primary: "color principal",
      secondary: "color secundario",
      accent: "color de acento",
    },
  },
  actions: {
    discard: "Descartar cambios",
    save: "Guardar marca",
    saving: "Guardando…",
    saved: "Marca guardada",
  },
  errors: {
    invalidColor: "Use el formato #RRGGBB, por ejemplo #1D6C4E.",
    tooLong: "Es demasiado largo. Acórtelo.",
    code: {
      invalid_file_type: "El archivo no es una imagen PNG, JPG o WebP.",
      file_too_large: "El archivo pesa demasiado. Elija uno más liviano.",
      image_too_large: "La imagen es demasiado grande. Use una de hasta 4096 px por lado.",
      invalid: "El valor no es válido.",
      too_long: "Es demasiado largo. Acórtelo.",
    },
  },
} as const;
