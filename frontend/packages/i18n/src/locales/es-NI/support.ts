/** Support mode in the panel: a Ceiba operator looking at a business, read-only. */
export const support = {
  mode: "Modo soporte",
  readOnly: "Solo lectura",
  expiresAt: "Vence a las {{time}}, quedan {{minutes}} min",
  reason: "Motivo: {{reason}}",
  exit: "Salir del modo soporte",
  expiredTitle: "Su acceso de soporte venció",
  expiredAt:
    "El acceso a {{organization}} terminó a las {{time}}. Para seguir, pida uno nuevo con su motivo.",
  ended: "El acceso a {{organization}} terminó. Para seguir, pida uno nuevo con su motivo.",
  endedUnknown: "Para seguir, pida un acceso nuevo desde el back-office con su motivo.",
  askAgain: "Pedir otro acceso",
  backToOrganizations: "Volver a organizaciones",
  invalidTitle: "Este enlace ya no sirve",
  suspended: {
    title: "Organización suspendida",
    body: "{{names}} está suspendida. Sus datos no se han borrado.",
    contact: "Para reactivarla, comuníquese con Ceiba: {{contact}}.",
    askAccountPerson: "Escriba a la persona de Ceiba que lleva su cuenta.",
  },
  invalidDescription:
    "Cada enlace abre el modo soporte una sola vez y dura poco. Pida uno nuevo desde el back-office.",
} as const;
