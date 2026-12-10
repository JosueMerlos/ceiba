import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { branch, ids, meFixture, problem } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { server, signedInBackend } from "../../test/server";
import {
  CUSTOMER_PERMISSIONS,
  consentFixture,
  consentsUrl,
  customerFixture,
  customerId,
  customerStats,
  customersUrl,
  historyHandler,
  historyPage,
  statsUrl,
  visitFixture,
  type HistoryWhen,
} from "./test-support";

const ROUTE = `/customers/${customerId}`;
const BACKEND = (
  modules = ["appointments"],
  permissions: string[] | undefined = undefined,
  extraPermissions: string[] = CUSTOMER_PERMISSIONS,
) =>
  signedInBackend({
    me: meFixture({ role: "receptionist", modules, permissions, extraPermissions }),
  });

// The suite runs on a frozen day (9:00 a. m. of 28 Dec in Managua), so "today" and "tomorrow" never move.
const NOW = "2026-12-28T15:00:00.000Z";
type Visit = ReturnType<typeof visitFixture>;
type Consent = ReturnType<typeof consentFixture>;
const past = (overrides: Parameters<typeof visitFixture>[0] = {}) =>
  visitFixture({ status: "completed", starts_at: "2026-12-20T18:00:00.000Z", ...overrides });
const ahead = (overrides: Parameters<typeof visitFixture>[0] = {}) =>
  visitFixture({ status: "confirmed", starts_at: "2027-01-15T16:00:00.000Z", ...overrides });

interface HistoryRequest {
  when: string | null;
  after: string | null;
}

const backend = ({
  modules = ["appointments"],
  permissions = undefined as string[] | undefined,
  customer = customerFixture(),
  upcoming = [] as Visit[],
  pastVisits = [visitFixture()],
  lists,
  stats,
  onStats,
  requests = [],
  consents = [],
  extraPermissions = CUSTOMER_PERMISSIONS,
}: {
  modules?: string[];
  permissions?: string[];
  customer?: ReturnType<typeof customerFixture>;
  upcoming?: Visit[];
  pastVisits?: Visit[];
  lists?: Record<HistoryWhen, Record<string, ReturnType<typeof historyPage>>>;
  stats?: ReturnType<typeof customerStats>;
  onStats?(): void;
  requests?: HistoryRequest[];
  consents?: Consent[];
  extraPermissions?: string[];
} = {}) => {
  BACKEND(modules, permissions, extraPermissions);
  const figures =
    stats ??
    customerStats({
      total: upcoming.length + pastVisits.length,
      upcoming: upcoming.length,
      past: pastVisits.length,
    });
  server.use(
    http.get(`${customersUrl()}/${customerId}`, () => HttpResponse.json({ data: customer })),
    historyHandler(
      lists ?? { upcoming: { "": historyPage(upcoming) }, past: { "": historyPage(pastVisits) } },
      requests,
    ),
    http.get(statsUrl(), () => {
      onStats?.();
      return HttpResponse.json({ data: figures });
    }),
    http.get(consentsUrl(), () => HttpResponse.json({ data: consents })),
  );
};

const statsRegion = () => screen.findByRole("region", { name: "Resumen de citas" });
/** Each figure is a term and its definition in a description list. */
const figures = async (region: HTMLElement) => {
  const terms = await within(region).findAllByRole("term");
  const definitions = within(region).getAllByRole("definition");
  expect(terms).toHaveLength(definitions.length);
  return Object.fromEntries(
    terms.map((term, index) => [term.textContent, definitions[index]!.textContent]),
  );
};
/** Dates and times carry non-breaking spaces; compare text as people read it. */
const read = (node: Element) => (node.textContent ?? "").replace(/\s+/g, " ").trim();
const historyRegion = () => screen.findByRole("region", { name: "Citas" });
const monthsOf = (panel: HTMLElement) =>
  within(panel)
    .getAllByRole("heading", { level: 3 })
    .map((node) => node.textContent);
const rowsOf = (panel: HTMLElement) => within(panel).getAllByRole("listitem");
/**
 * The font-size utility a node renders with: its own or the nearest ancestor's (jsdom computes no Tailwind). Undefined
 * means the browser's 16 px default.
 */
const fontSizeOf = (node: Element) => {
  const size = /^text-(xs|sm|base|lg|\d?xl|\[[\d.]+(rem|px)\])$/;
  for (let current: Element | null = node; current; current = current.parentElement) {
    const found = [...current.classList].find((name) => size.test(name));
    if (found) return found;
  }
  return undefined;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => vi.useRealTimers());

describe("ficha de cliente", () => {
  it("AC17: el encabezado lleva teléfono que llama, correo, «Sin recordatorios» y el mes corto de alta", async () => {
    backend({ customer: customerFixture({ email: "fernanda.ruiz@correo.com" }) });
    await renderApp({ route: ROUTE });

    expect(await screen.findByRole("heading", { level: 1, name: "Fernanda Ruiz" })).toBeTruthy();
    const phone = screen.getByRole("link", { name: "+505 8812 3456" });
    expect(phone.getAttribute("href")).toBe("tel:+50588123456");
    expect(screen.getByText("fernanda.ruiz@correo.com")).toBeTruthy();
    expect(screen.getByText("Sin recordatorios")).toBeTruthy();
    expect(screen.getByText("Cliente desde mar. 2026")).toBeTruthy();
    expect(screen.queryByText("Nuevo")).toBeNull();
    expect(screen.queryByRole("button", { name: "Agregar correo" })).toBeNull();
    expect(screen.getByRole("button", { name: "Editar datos" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Nueva cita" }).getAttribute("href")).toBe(
      `/agenda?customer=${customerId}`,
    );
  });

  it("sin correo ofrece «Agregar correo», que abre «Editar datos»", async () => {
    backend();
    const { user } = await renderApp({ route: ROUTE });

    await user.click(await screen.findByRole("button", { name: "Agregar correo" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar datos" });
    expect(within(dialog).getByLabelText("Correo")).toHaveProperty("value", "");
  });

  it("AC17: cifras, banda de la próxima cita, segmentado, citas por mes y tarjetas de la derecha", async () => {
    backend({
      customer: customerFixture({
        email: "fernanda.ruiz@correo.com",
        notes: "Prefiere citas temprano.",
      }),
      stats: customerStats({
        total: 14,
        attended: 9,
        no_show: 1,
        last_visit_at: "2026-11-11T15:30:00.000Z",
        upcoming: 4,
        past: 10,
      }),
      upcoming: [
        ahead({
          id: "u1",
          starts_at: "2026-12-29T16:00:00.000Z",
          services: [service("Corte de dama")],
        }),
        ahead({ id: "u2", status: "scheduled", starts_at: "2026-12-31T19:00:00.000Z" }),
        ahead({ id: "u3", starts_at: "2027-01-12T17:00:00.000Z" }),
      ],
      pastVisits: [past({ id: "p1" })],
    });
    await renderApp({ route: ROUTE });

    expect(await figures(await statsRegion())).toEqual({
      Citas: "14",
      Asistió: "9 de 10",
      "No asistió": "1",
      "Última visita": "11 nov.",
    });

    const band = await screen.findByRole("region", { name: "Próxima cita" });
    expect(within(band).getByText("dic")).toBeTruthy();
    expect(within(band).getByText("29")).toBeTruthy();
    expect(within(band).getByText("Próxima cita · mañana")).toBeTruthy();
    expect(within(band).getByText("10:00 a. m. · Corte de dama con Rosa Martínez")).toBeTruthy();
    expect(within(band).getByRole("link", { name: "Reprogramar" }).getAttribute("href")).toBe(
      "/agenda?date=2026-12-29",
    );
    expect(within(band).getByRole("link", { name: "Cancelar" }).getAttribute("href")).toBe(
      "/agenda?date=2026-12-29",
    );

    const history = await historyRegion();
    const tablist = within(history).getByRole("tablist", { name: "Filtrar citas" });
    expect(within(tablist).getAllByRole("tab").map(read)).toEqual(["Próximas · 4", "Pasadas · 10"]);
    const upcoming = await within(history).findByRole("tabpanel", { name: "Próximas · 4" });
    expect(monthsOf(upcoming)).toEqual(["Diciembre 2026", "Enero 2027"]);
    const first = rowsOf(upcoming)[0]!;
    expect(within(first).getByText("29")).toBeTruthy();
    expect(within(first).getByText("10:00 a. m.")).toBeTruthy();
    expect(within(first).getByText("Corte de dama")).toBeTruthy();
    expect(within(first).getByText("Rosa Martínez")).toBeTruthy();
    expect(within(first).getByText("Confirmada")).toBeTruthy();
    expect(within(history).queryByRole("columnheader")).toBeNull();
    expect(within(history).queryByText(/Solo las citas de/)).toBeNull();

    const notes = screen.getByRole("region", { name: "Notas del negocio" });
    expect(within(notes).getByText("Prefiere citas temprano.")).toBeTruthy();
    expect(within(notes).getByRole("button", { name: "Editar notas" })).toBeTruthy();
    const reminders = screen.getByRole("region", { name: "Recordatorios" });
    expect(
      await within(reminders).findByText("No recibe recordatorios hasta que acepte recibirlos."),
    ).toBeTruthy();
    expect(within(reminders).getByRole("button", { name: "Aceptó por WhatsApp" })).toBeTruthy();
    expect(within(reminders).getByRole("button", { name: "Aceptó por correo" })).toBeTruthy();
  });

  it("el texto de la ficha va a 14 px: notas, canales, banda, filas y la invitación a agendar", async () => {
    backend({
      upcoming: [ahead({ id: "u1", services: [service("Corte de dama")] })],
      pastVisits: [past({ id: "p1" })],
      consents: [consentFixture()],
    });
    await renderApp({ route: ROUTE });

    const band = await screen.findByRole("region", { name: "Próxima cita" });
    const upcoming = await within(await historyRegion()).findByRole("tabpanel", {
      name: /Próximas/,
    });
    const row = rowsOf(upcoming)[0]!;
    const notes = screen.getByRole("region", { name: "Notas del negocio" });
    const reminders = screen.getByRole("region", { name: "Recordatorios" });
    await within(reminders).findByText("Aceptó el 3 mar. 2026");
    for (const node of [
      within(notes).getByText("Sin notas."),
      within(reminders).getByText("WhatsApp"),
      within(reminders).getByText("Correo"),
      within(band).getByText(/Corte de dama con Rosa Martínez/),
      within(band).getByRole("link", { name: "Reprogramar" }),
      within(band).getByRole("link", { name: "Cancelar" }),
      within(row).getByText("Corte de dama"),
      within(row).getByText("Rosa Martínez"),
    ]) {
      expect([node.textContent, fontSizeOf(node)]).toEqual([node.textContent, "text-sm"]);
    }
  });

  it("«Última visita» de otro año lleva el año: «11 nov. 2024»", async () => {
    backend({
      stats: customerStats({
        total: 1,
        attended: 1,
        past: 1,
        last_visit_at: "2024-11-11T15:00:00.000Z",
      }),
    });
    await renderApp({ route: ROUTE });

    expect((await figures(await statsRegion()))["Última visita"]).toBe("11 nov. 2024");
  });

  it("con permiso de modificar citas y sin el de crearlas, la banda ofrece «Reprogramar» y «Cancelar» pero no «Nueva cita»", async () => {
    backend({
      permissions: ["appointments.appointment.read", "appointments.appointment.update"],
      upcoming: [ahead()],
    });
    await renderApp({ route: ROUTE });

    const band = await screen.findByRole("region", { name: "Próxima cita" });
    expect(within(band).getByRole("link", { name: "Reprogramar" })).toBeTruthy();
    expect(within(band).getByRole("link", { name: "Cancelar" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Nueva cita" })).toBeNull();
  });

  it("con permiso de crear citas y sin el de modificarlas, la banda no ofrece «Reprogramar» ni «Cancelar»", async () => {
    backend({
      permissions: ["appointments.appointment.read", "appointments.appointment.create"],
      upcoming: [ahead()],
    });
    await renderApp({ route: ROUTE });

    const band = await screen.findByRole("region", { name: "Próxima cita" });
    expect(within(band).queryByRole("link", { name: "Reprogramar" })).toBeNull();
    expect(within(band).queryByRole("link", { name: "Cancelar" })).toBeNull();
    expect(screen.getByRole("link", { name: "Nueva cita" })).toBeTruthy();
  });

  it("la invitación a agendar del cliente nuevo va a 14 px", async () => {
    backend({ upcoming: [], pastVisits: [] });
    await renderApp({ route: ROUTE });

    const history = await historyRegion();
    expect(fontSizeOf(await within(history).findByText("Agende su primera cita"))).toBe("text-sm");
  });

  it("«Editar notas» abre «Editar datos» con las notas actuales", async () => {
    backend({ customer: customerFixture({ notes: "Prefiere citas temprano" }) });
    const { user } = await renderApp({ route: ROUTE });

    const notes = await screen.findByRole("region", { name: "Notas del negocio" });
    await user.click(within(notes).getByRole("button", { name: "Editar notas" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar datos" });
    expect(within(dialog).getByLabelText("Notas del negocio")).toHaveProperty(
      "value",
      "Prefiere citas temprano",
    );
  });

  it.each([
    ["hoy", "2026-12-28T17:00:00.000Z", "Próxima cita · hoy"],
    ["otra fecha", "2027-01-05T17:00:00.000Z", "Próxima cita · mar 5 ene 2027"],
  ])("la banda dice cuándo es la próxima cita (%s)", async (_case, startsAt, label) => {
    backend({ upcoming: [ahead({ starts_at: startsAt })] });
    await renderApp({ route: ROUTE });

    const band = await screen.findByRole("region", { name: "Próxima cita" });
    expect(within(band).getByText(label)).toBeTruthy();
  });

  it("AC18: un cliente recién creado es «Nuevo», sin cifras ni segmentado, y lo invita a agendar", async () => {
    backend({
      // 8:12 a. m. of today in Managua.
      customer: customerFixture({ created_at: "2026-12-28T14:12:00.000Z" }),
      upcoming: [],
      pastVisits: [],
    });
    await renderApp({ route: ROUTE });

    expect(await screen.findByText("Nuevo")).toBeTruthy();
    expect(screen.getByText("Creado hoy, 8:12 a. m.")).toBeTruthy();
    expect(screen.queryByText(/Cliente desde/)).toBeNull();
    const history = await historyRegion();
    expect(await within(history).findByText("Ninguna todavía en Sucursal Centro")).toBeTruthy();
    expect(within(history).getByText("Agende su primera cita")).toBeTruthy();
    expect(within(history).getByRole("link", { name: "Agendar cita" }).getAttribute("href")).toBe(
      `/agenda?customer=${customerId}`,
    );
    expect(within(history).queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("region", { name: "Resumen de citas" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Próxima cita" })).toBeNull();
    expect(await screen.findByRole("region", { name: "Completar la ficha" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aceptó por WhatsApp" })).toBeTruthy();
  });

  it("creado ayer en la sucursal no es «Nuevo», aunque en UTC sea hoy", async () => {
    // 05:30 UTC of the 28th is 11:30 p. m. of the 27th in Managua.
    backend({ customer: customerFixture({ created_at: "2026-12-28T05:30:00.000Z" }) });
    await renderApp({ route: ROUTE });

    expect(await screen.findByText("Cliente desde dic. 2026")).toBeTruthy();
    expect(screen.queryByText("Nuevo")).toBeNull();
  });

  it("AC21: el segmentado cuenta con las cifras del servidor", async () => {
    backend({
      stats: customerStats({ total: 8, attended: 2, no_show: 1, upcoming: 3, past: 5 }),
      upcoming: [ahead()],
      pastVisits: [past()],
    });
    await renderApp({ route: ROUTE });

    const history = await historyRegion();
    expect(await within(history).findByRole("tab", { name: "Próximas · 3" })).toBeTruthy();
    expect(within(history).getByRole("tab", { name: "Pasadas · 5" })).toBeTruthy();
  });

  it("AC23: Próximas pide su propia lista y enseña las 2 aunque haya 105 pasadas antes", async () => {
    const requests: HistoryRequest[] = [];
    const many = Array.from({ length: 100 }, (_, index) =>
      past({ id: `p${index}`, services: [service(`Pasada ${index}`)] }),
    );
    backend({
      stats: customerStats({ total: 107, attended: 105, upcoming: 2, past: 105 }),
      lists: {
        upcoming: {
          "": historyPage([
            ahead({ id: "u1", services: [service("Primera futura")] }),
            ahead({
              id: "u2",
              starts_at: "2027-02-01T16:00:00.000Z",
              services: [service("Segunda futura")],
            }),
          ]),
        },
        past: { "": historyPage(many, "cursor-2") },
      },
      requests,
    });
    const { user } = await renderApp({ route: ROUTE });

    const history = await historyRegion();
    const upcoming = await within(history).findByRole("tabpanel", { name: "Próximas · 2" });
    expect(await within(upcoming).findByText("Primera futura")).toBeTruthy();
    expect(within(upcoming).getByText("Segunda futura")).toBeTruthy();
    expect(within(upcoming).queryByText("Pasada 0")).toBeNull();
    expect(requests).toEqual([{ when: "upcoming", after: null }]);

    await user.click(within(history).getByRole("tab", { name: "Pasadas · 105" }));
    const pastPanel = within(history).getByRole("tabpanel", { name: "Pasadas · 105" });
    expect(await within(pastPanel).findByText("Pasada 0")).toBeTruthy();
    expect(requests.map((request) => request.when)).toEqual(["upcoming", "past"]);
  });

  it("sin próximas y con pasadas, abre en «Pasadas»", async () => {
    backend({ upcoming: [], pastVisits: [past(), past({ id: "p2" })] });
    await renderApp({ route: ROUTE });

    const history = await historyRegion();
    const tab = await within(history).findByRole("tab", { name: "Pasadas · 2" });
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(within(history).getByRole("tab", { name: "Próximas · 0" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Próxima cita" })).toBeNull();
    const panel = within(history).getByRole("tabpanel", { name: "Pasadas · 2" });
    expect(await within(panel).findAllByRole("listitem")).toHaveLength(2);
  });

  it("«Cargar más» de Pasadas pide la página siguiente de Pasadas sin volver a pedir Próximas", async () => {
    const requests: HistoryRequest[] = [];
    backend({
      stats: customerStats({ total: 3, upcoming: 1, past: 2 }),
      lists: {
        upcoming: { "": historyPage([ahead({ services: [service("Futura")] })]) },
        past: {
          "": historyPage([past({ id: "p1", services: [service("Pasada uno")] })], "c2"),
          c2: historyPage([
            past({
              id: "p2",
              starts_at: "2026-11-05T18:00:00.000Z",
              services: [service("Pasada dos")],
            }),
          ]),
        },
      },
      requests,
    });
    const { user } = await renderApp({ route: ROUTE });

    const history = await historyRegion();
    const upcomingPanel = await within(history).findByRole("tabpanel", { name: "Próximas · 1" });
    expect(await within(upcomingPanel).findByText("Futura")).toBeTruthy();
    expect(within(upcomingPanel).queryByRole("button", { name: "Cargar más" })).toBeNull();

    await user.click(within(history).getByRole("tab", { name: "Pasadas · 2" }));
    const pastPanel = within(history).getByRole("tabpanel", { name: "Pasadas · 2" });
    await user.click(await within(pastPanel).findByRole("button", { name: "Cargar más" }));

    expect(await within(pastPanel).findByText("Pasada dos")).toBeTruthy();
    expect(monthsOf(pastPanel)).toEqual(["Diciembre 2026", "Noviembre 2026"]);
    expect(within(pastPanel).queryByRole("button", { name: "Cargar más" })).toBeNull();
    expect(requests).toEqual(
      expect.arrayContaining([
        { when: "past", after: null },
        { when: "past", after: "c2" },
      ]),
    );
    expect(requests.filter((request) => request.when === "upcoming")).toHaveLength(1);
  });

  it("si una lista no carga lo dice en su pestaña y la otra sigue", async () => {
    backend({
      stats: customerStats({ total: 2, upcoming: 1, past: 1 }),
      // No page for Pasadas: the server fails that list only.
      lists: {
        upcoming: { "": historyPage([ahead({ services: [service("Futura")] })]) },
        past: {},
      },
    });
    const { user } = await renderApp({ route: ROUTE });

    const history = await historyRegion();
    const upcomingPanel = await within(history).findByRole("tabpanel", { name: "Próximas · 1" });
    expect(await within(upcomingPanel).findByText("Futura")).toBeTruthy();
    await user.click(within(history).getByRole("tab", { name: "Pasadas · 1" }));
    const pastPanel = within(history).getByRole("tabpanel", { name: "Pasadas · 1" });
    expect(await within(pastPanel).findByRole("alert")).toBeTruthy();
    expect(within(pastPanel).getByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  it("las dos listas se agrupan por mes en el orden del servidor", async () => {
    backend({
      upcoming: [
        ahead({
          id: "u1",
          starts_at: "2026-12-30T16:00:00.000Z",
          services: [service("Fin de año")],
        }),
        ahead({ id: "u2", starts_at: "2027-01-15T16:00:00.000Z", services: [service("Enero")] }),
      ],
      pastVisits: [
        past({
          id: "d2",
          starts_at: "2026-12-20T18:00:00.000Z",
          services: [service("Peinado de diciembre")],
        }),
        past({
          id: "d1",
          starts_at: "2026-12-04T18:00:00.000Z",
          services: [service("Corte de diciembre")],
        }),
        past({
          id: "n",
          starts_at: "2026-11-10T18:00:00.000Z",
          services: [service("Corte de noviembre")],
        }),
      ],
    });
    const { user } = await renderApp({ route: ROUTE });

    const history = await historyRegion();
    const upcoming = await within(history).findByRole("tabpanel", { name: "Próximas · 2" });
    await within(upcoming).findByText("Fin de año");
    expect(monthsOf(upcoming)).toEqual(["Diciembre 2026", "Enero 2027"]);

    await user.click(within(history).getByRole("tab", { name: "Pasadas · 3" }));
    const pastPanel = within(history).getByRole("tabpanel", { name: "Pasadas · 3" });
    expect(monthsOf(pastPanel)).toEqual(["Diciembre 2026", "Noviembre 2026"]);
    const rows = rowsOf(pastPanel);
    expect(rows).toHaveLength(3);
    expect(read(rows[0]!)).toContain("Peinado de diciembre");
    expect(read(rows[1]!)).toContain("Corte de diciembre");
    expect(read(rows[2]!)).toContain("Corte de noviembre");
  });

  it("las pestañas se recorren con las flechas", async () => {
    backend({ upcoming: [ahead()], pastVisits: [past()] });
    const { user } = await renderApp({ route: ROUTE });

    const history = await historyRegion();
    const upcoming = await within(history).findByRole("tab", { name: "Próximas · 1" });
    upcoming.focus();
    await user.keyboard("{ArrowRight}");

    expect(
      within(history).getByRole("tab", { name: "Pasadas · 1" }).getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("si las cifras no cargan lo dice y deja reintentar, sin ocultarlo", async () => {
    backend();
    server.use(http.get(statsUrl(), () => HttpResponse.json({}, { status: 500 })));
    await renderApp({ route: ROUTE });

    const stats = await statsRegion();
    expect(await within(stats).findByRole("alert")).toBeTruthy();
    expect(within(stats).getByRole("button", { name: "Reintentar" })).toBeTruthy();
  });

  it("las filas usan el día y la hora de la sucursal aunque el navegador esté en otra zona, con su estado", async () => {
    // 03:30 UTC del 2 de noviembre es el 1 de noviembre, 9:30 p. m., en Managua.
    backend({
      pastVisits: [
        visitFixture({ status: "no_show", id: "0198f0a0-0000-7000-8000-00000000d002" }),
        visitFixture({ status: "cancelled", id: "0198f0a0-0000-7000-8000-00000000d003" }),
        visitFixture(),
      ],
    });
    await renderApp({ route: ROUTE });

    const history = await historyRegion();
    const pastPanel = await within(history).findByRole("tabpanel", { name: "Pasadas · 3" });
    const rows = await within(pastPanel).findAllByRole("listitem");
    expect(monthsOf(pastPanel)).toEqual(["Noviembre 2026"]);
    expect(within(rows[0]!).getByText("1")).toBeTruthy();
    expect(within(rows[0]!).getByText("9:30 p. m.")).toBeTruthy();
    expect(within(rows[0]!).getByText("Corte de cabello")).toBeTruthy();
    expect(within(rows[0]!).getByText("Rosa Martínez")).toBeTruthy();
    expect(within(rows[0]!).getByText("No asistió")).toBeTruthy();
    expect(within(rows[1]!).getByText("Cancelada")).toBeTruthy();
    expect(within(rows[2]!).getByText("Completada")).toBeTruthy();
  });

  it("sin el módulo de citas no pide cifras ni historial y lo explica", async () => {
    let statsCalls = 0;
    const requests: HistoryRequest[] = [];
    backend({ modules: [], onStats: () => (statsCalls += 1), requests });
    await renderApp({ route: ROUTE });

    expect(
      await screen.findByText("El historial de citas aparece cuando la empresa usa la agenda."),
    ).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Resumen de citas" })).toBeNull();
    expect(statsCalls).toBe(0);
    expect(requests).toEqual([]);
  });

  it("sin permiso de citas no pide cifras y lo explica", async () => {
    let statsCalls = 0;
    backend({ permissions: [], onStats: () => (statsCalls += 1) });
    await renderApp({ route: ROUTE });

    expect(await screen.findByText("Su rol no incluye el historial de citas.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Resumen de citas" })).toBeNull();
    expect(statsCalls).toBe(0);
  });

  it("editar datos abre el panel con los datos actuales y guarda solo lo cambiado", async () => {
    backend({ customer: customerFixture({ notes: "Prefiere citas temprano" }) });
    let body: unknown;
    server.use(
      http.patch(`${customersUrl()}/${customerId}`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ data: customerFixture({ full_name: "Fernanda Ruiz López" }) });
      }),
    );
    const { user } = await renderApp({ route: ROUTE });

    await user.click(await screen.findByRole("button", { name: "Editar datos" }));
    const dialog = await screen.findByRole("dialog", { name: "Editar datos" });
    expect(within(dialog).getByLabelText("Notas del negocio")).toHaveProperty(
      "value",
      "Prefiere citas temprano",
    );
    const name = within(dialog).getByLabelText("Nombre completo");
    await user.clear(name);
    await user.type(name, "Fernanda Ruiz López");
    expect(within(dialog).getAllByRole("button", { name: /guardar/i })).toHaveLength(1);
    await user.click(within(dialog).getByRole("button", { name: "Guardar cliente" }));

    await screen.findByText("Cliente actualizado");
    expect(body).toEqual({ full_name: "Fernanda Ruiz López" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("con «Todas las sucursales» y varias pide elegir una en el selector global", async () => {
    signedInBackend({
      me: meFixture({
        role: "company_manager",
        extraPermissions: CUSTOMER_PERMISSIONS,
        branch: null,
      }),
      branches: [
        branch(ids.branchA, ids.companyA, "Sucursal Centro"),
        branch(ids.branchA2, ids.companyA, "Sucursal Norte"),
      ],
    });
    await renderApp({ route: ROUTE });

    expect(await screen.findByRole("heading", { name: "Elija una sucursal" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Fernanda Ruiz" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("un cliente archivado lo dice, conserva su historial y no ofrece editar ni agendar", async () => {
    backend({ customer: customerFixture({ archived_at: "2026-11-10T12:00:00.000Z" }) });
    await renderApp({ route: ROUTE });

    expect(await screen.findByText("Archivado")).toBeTruthy();
    const history = await historyRegion();
    expect(await within(history).findByText("Corte de cabello")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar datos" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Agregar correo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar notas" })).toBeNull();
  });
});

function service(name: string) {
  return { service_id: "0198f0a0-0000-7000-8000-00000000f001", name };
}

describe("recordatorios y consentimiento en la ficha", () => {
  const reminders = () => screen.findByRole("region", { name: "Recordatorios" });
  // A customer with history: «Completar la ficha» is not on screen, only the reminders card.
  const withHistory = { pastVisits: [visitFixture()] };

  it("con WhatsApp vigente: «Aceptó el 3 mar. 2026», correo sin consentimiento y el chip lo dice", async () => {
    backend({
      ...withHistory,
      consents: [
        consentFixture(),
        consentFixture({
          id: "0198f0a0-0000-7000-8000-00000000a102",
          channel: "email",
          revoked_at: "2026-04-01T15:00:00.000Z",
          revoke_source: "staff_entry",
        }),
      ],
    });
    await renderApp({ route: ROUTE });

    const card = await reminders();
    expect(await within(card).findByText("Aceptó el 3 mar. 2026")).toBeTruthy();
    // Each row's parts, as separate pieces: channel, state and its action.
    const rows = within(card)
      .getAllByRole("listitem")
      .map((row) =>
        [...row.children]
          .map((part) => part.textContent)
          .filter(Boolean)
          .join(" "),
      );
    expect(rows).toEqual(["WhatsApp Aceptó el 3 mar. 2026 Retirar", "Correo Sin consentimiento"]);
    expect(screen.getByText("WhatsApp: acepta recordatorios")).toBeTruthy();
    expect(screen.queryByText("Sin recordatorios")).toBeNull();
    expect(within(card).getByRole("button", { name: "Aceptó por correo" })).toBeTruthy();
    expect(within(card).queryByRole("button", { name: "Aceptó por WhatsApp" })).toBeNull();
  });

  it("sin consentimientos, «Aceptó por WhatsApp» lo registra y la tarjeta cambia", async () => {
    const bodies: unknown[] = [];
    let consents: Consent[] = [];
    backend(withHistory);
    server.use(
      http.get(consentsUrl(), () => HttpResponse.json({ data: consents })),
      http.post(consentsUrl(), async ({ request }) => {
        bodies.push(await request.json());
        consents = [consentFixture({ granted_at: NOW })];
        return HttpResponse.json({ data: consents[0] }, { status: 201 });
      }),
    );
    const { user } = await renderApp({ route: ROUTE });

    const card = await reminders();
    expect(
      await within(card).findByText("No recibe recordatorios hasta que acepte recibirlos."),
    ).toBeTruthy();
    expect(screen.getByText("Sin recordatorios")).toBeTruthy();
    await user.click(within(card).getByRole("button", { name: "Aceptó por WhatsApp" }));

    expect(await within(card).findByText("Aceptó el 28 dic. 2026")).toBeTruthy();
    expect(bodies).toEqual([{ purpose: "appointment_reminders", channel: "whatsapp" }]);
    expect(await screen.findByText("Recordatorios por WhatsApp registrados")).toBeTruthy();
    expect(screen.getByText("WhatsApp: acepta recordatorios")).toBeTruthy();
  });

  it("sin permiso de editar clientes muestra el estado sin botones", async () => {
    backend({
      ...withHistory,
      extraPermissions: ["platform.customer.read"],
      consents: [consentFixture()],
    });
    await renderApp({ route: ROUTE });

    const card = await reminders();
    expect(await within(card).findByText("Aceptó el 3 mar. 2026")).toBeTruthy();
    expect(within(card).queryByRole("button")).toBeNull();
  });

  it("si registrar falla lo dice y el estado no cambia", async () => {
    backend(withHistory);
    server.use(
      http.post(consentsUrl(), () =>
        HttpResponse.json(problem(500, "internal.error"), { status: 500 }),
      ),
    );
    const { user } = await renderApp({ route: ROUTE });

    const card = await reminders();
    await user.click(await within(card).findByRole("button", { name: "Aceptó por WhatsApp" }));

    expect(await screen.findByText("No se pudo registrar. Inténtelo de nuevo.")).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Aceptó por WhatsApp" })).toBeTruthy();
    expect(screen.getByText("Sin recordatorios")).toBeTruthy();
  });

  it("sin correo, «Aceptó por correo» está deshabilitado y explica por qué", async () => {
    backend(withHistory);
    await renderApp({ route: ROUTE });

    const button = await within(await reminders()).findByRole("button", {
      name: "Aceptó por correo",
    });
    expect(button).toHaveProperty("disabled", true);
    expect(button.getAttribute("aria-describedby")).toBeTruthy();
    expect(
      document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent,
    ).toBe("Agregue un correo para registrarlo.");
  });

  it("«Retirar» pide confirmación y retira el consentimiento de ese canal", async () => {
    const consent = consentFixture();
    const deleted: string[] = [];
    let consents: Consent[] = [consent];
    backend(withHistory);
    server.use(
      http.get(consentsUrl(), () => HttpResponse.json({ data: consents })),
      http.delete(`${consentsUrl()}/:id`, ({ params }) => {
        deleted.push(String(params.id));
        consents = [{ ...consent, revoked_at: NOW, revoke_source: "staff_entry" }];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = await renderApp({ route: ROUTE });

    const card = await reminders();
    await user.click(
      await within(card).findByRole("button", { name: "Retirar el consentimiento de WhatsApp" }),
    );
    const confirm = await screen.findByRole("alertdialog", {
      name: "¿Retirar el consentimiento de WhatsApp?",
    });
    await user.click(within(confirm).getByRole("button", { name: "Retirar" }));

    expect(
      await within(card).findByText("No recibe recordatorios hasta que acepte recibirlos."),
    ).toBeTruthy();
    expect(deleted).toEqual([consent.id]);
    expect(screen.getByText("Sin recordatorios")).toBeTruthy();
  });

  it("«Completar la ficha» marca lo hecho, lleva a cada paso y desaparece cuando está todo", async () => {
    backend({ upcoming: [], pastVisits: [] });
    const { user } = await renderApp({ route: ROUTE });

    const steps = await screen.findByRole("region", { name: "Completar la ficha" });
    const [done, ...pending] = within(steps).getAllByRole("listitem");
    // A step already done is not something to click: it says so, and only the pending ones are buttons.
    expect(within(done!).getByText("Nombre y teléfono")).toBeTruthy();
    expect(within(done!).getByText("Hecho")).toBeTruthy();
    expect(within(done!).queryByRole("button")).toBeNull();
    expect(pending.map((step) => within(step).getByRole("button"))).toHaveLength(2);
    const consentStep = within(steps).getByRole("button", { name: /Registrar consentimiento/ });
    expect(within(consentStep).getByText("Para enviarle recordatorios")).toBeTruthy();
    await user.click(within(steps).getByRole("button", { name: /Registrar consentimiento/ }));
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Aceptó por WhatsApp" }),
    );

    await user.click(within(steps).getByRole("button", { name: /Agregar correo/ }));
    expect(await screen.findByRole("dialog", { name: "Editar datos" })).toBeTruthy();
  });

  it("«Completar la ficha» no aparece si ya tiene correo y consentimiento", async () => {
    backend({
      upcoming: [],
      pastVisits: [],
      customer: customerFixture({ email: "fernanda.ruiz@correo.com" }),
      consents: [consentFixture()],
    });
    await renderApp({ route: ROUTE });

    expect(await within(await reminders()).findByText("Aceptó el 3 mar. 2026")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Completar la ficha" })).toBeNull();
  });
});
