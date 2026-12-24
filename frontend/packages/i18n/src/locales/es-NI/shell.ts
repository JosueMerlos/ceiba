export const shell = {
  skipLink: "Saltar al contenido",
  goHome: "Ir al inicio de Ceiba",
  navigation: "Navegación principal",
  userMenu: "Cuenta de {{name}}",
  context: {
    menuLabel: "Cambiar el contexto de trabajo",
    organization: "Organización",
    company: "Empresa",
    branch: "Sucursal",
    allBranches: "Todas las sucursales",
    suspended: "{{name}} (suspendida)",
    loadError: "No se pudo cargar el contexto de trabajo.",
  },
  sidebar: {
    collapse: "Contraer menú",
    expand: "Expandir menú",
  },
  nav: {
    agenda: "Agenda",
    summary: "Resumen de citas",
    customers: "Clientes",
    users: "Usuarios",
    services: "Servicios",
    professionals: "Profesionales",
    resources: "Recursos",
    branches: "Sucursales",
    branding: "Marca",
    apiKeys: "Claves de API",
  },
  noContext: {
    title: "Todavía no tiene acceso a ninguna empresa",
    description:
      "Su cuenta existe, pero aún no tiene un rol asignado. Pida a quien administra su organización que le dé acceso.",
  },
  home: {
    title: "Inicio",
    greeting: "Hola, {{name}}",
    workingIn: "Trabajando en {{company}}",
    inBranch: "Sucursal: {{branch}}",
    noModules: "Su empresa todavía no tiene módulos activos.",
  },
} as const;
