import type { components } from "@ceiba/api-client";

type Page = components["schemas"]["PublicBookingPage"];

const week = [1, 2, 3, 4, 5, 6].flatMap((weekday) => [
  { weekday, opens_at: "08:00", closes_at: "12:00" },
  { weekday, opens_at: "13:00", closes_at: "18:00" },
]);

const noBrand: Page["branding"] = {
  brand_name: null,
  tagline: null,
  primary_color: null,
  secondary_color: null,
  accent_color: null,
  font_choice: null,
  assets: { logo: null, banner: null, favicon: null },
};

export const page: Page = {
  company: { name: "Estética Rosa", slug: "estetica-rosa", currency: "NIO", booking_enabled: true },
  branding: noBrand,
  branches: [
    {
      id: "branch-centro",
      name: "Sucursal Centro",
      address: "Plaza El Sol, módulo 6, Managua",
      phone_e164: "+50522701234",
      time_zone: "America/Managua",
      weekly_hours: week,
      service_overrides: [{ service_id: "dye", duration_minutes: null, price_minor: 110_000 }],
    },
    {
      id: "branch-altamira",
      name: "Sucursal Altamira",
      address: "Altamira, frente al parque, Managua",
      phone_e164: "+50522705678",
      time_zone: "America/Managua",
      weekly_hours: week,
      service_overrides: [],
    },
  ],
  services: [
    {
      id: "cut",
      name: "Corte de dama",
      category: "Cabello",
      duration_minutes: 45,
      price_minor: 35_000,
    },
    {
      id: "dye",
      name: "Tinte completo",
      category: "Color",
      duration_minutes: 90,
      price_minor: 120_000,
    },
    {
      id: "nails",
      name: "Manicure semipermanente",
      category: "Uñas",
      duration_minutes: 60,
      price_minor: 50_000,
    },
  ],
  professionals: [
    {
      id: "rosa",
      display_name: "Rosa Martínez",
      service_ids: ["cut", "dye"],
      branch_ids: ["branch-centro"],
    },
    {
      id: "ana",
      display_name: "Ana Gómez",
      service_ids: ["cut", "dye"],
      branch_ids: ["branch-centro"],
    },
    {
      id: "luis",
      display_name: "Luis Pérez",
      service_ids: ["cut"],
      branch_ids: ["branch-centro", "branch-altamira"],
    },
    {
      id: "karla",
      display_name: "Karla Mendieta",
      service_ids: ["nails"],
      branch_ids: ["branch-centro"],
    },
  ],
};

export const closedPage: Page = {
  ...page,
  company: { ...page.company, booking_enabled: false },
  branches: page.branches.map((branch) => ({ ...branch, service_overrides: [] })),
  services: [],
  professionals: [],
};
