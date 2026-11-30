import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { branch, ids, meFixture } from "../../test/fixtures";
import { renderApp } from "../../test/render-app";
import { server, signedInBackend } from "../../test/server";
import {
  CUSTOMER_PERMISSIONS,
  customerFixture,
  customerId,
  customerStats,
  customersUrl,
  historyUrl,
  statsUrl,
  visitFixture,
} from "./test-support";

const ROUTE = `/customers/${customerId}`;
const page = (data: unknown[]) => ({ data, page: { has_more: false, next_cursor: null } });
const BACKEND = (
  modules = ["appointments"],
  permissions: string[] | undefined = undefined,
  extraPermissions: string[] = CUSTOMER_PERMISSIONS,
) =>
  signedInBackend({
    me: meFixture({ role: "receptionist", modules, permissions, extraPermissions }),
  });

// The suite runs on a frozen day, so "past" and "upcoming" never depend on when it runs.
const NOW = "2026-12-28T15:00:00.000Z";
const past = (overrides: Parameters<typeof visitFixture>[0] = {}) =>
  visitFixture({ status: "completed", starts_at: "2026-12-20T18:00:00.000Z", ...overrides });

const backend = ({
  modules = ["appointments"],
  permissions = undefined as string[] | undefined,
  customer = customerFixture(),
  visits = [visitFixture()],
  stats = customerStats(),
  onStats,
}: {
  modules?: string[];
  permissions?: string[];
  customer?: ReturnType<typeof customerFixture>;
  visits?: ReturnType<typeof visitFixture>[];
  stats?: ReturnType<typeof customerStats>;
  onStats?(): void;
} = {}) => {
  BACKEND(modules, permissions);
  server.use(
    http.get(`${customersUrl()}/${customerId}`, () => HttpResponse.json({ data: customer })),
    http.get(historyUrl(), () => HttpResponse.json(page(visits))),
    http.get(statsUrl(), () => {
      onStats?.();
      return HttpResponse.json({ data: stats });
    }),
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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => vi.useRealTimers());

describe("ficha de cliente", () => {
  it("muestra nombre, contacto en chips y desde cuándo es cliente, en la zona de la sucursal", async () => {
    backend();
    await renderApp({ route: ROUTE });

    expect(await screen.findByRole("heading", { level: 1, name: "Fernanda Ruiz" })).toBeTruthy();
    expect(screen.getByText("+505 8812 3456")).toBeTruthy();
    expect(screen.getByText("Sin correo")).toBeTruthy();
    expect(screen.getByText("Cliente desde marzo de 2026.")).toBeTruthy();
  });

  it("AC4/AC2: resume las cifras de la sucursal y la última visita asistida", async () => {
    backend({
      stats: customerStats({
        total: 6,
        attended: 3,
        no_show: 1,
        last_visit_at: "2026-11-10T18:00:00.000Z",
      }),
    });
    await renderApp({ route: ROUTE });

    const shown = await figures(await statsRegion());
    expect(shown).toMatchObject({ Citas: "6", Asistió: "3 de 4", "No asistió": "1" });
    // The formatted date carries non-breaking spaces between its parts.
    expect(shown["Última visita"]).toMatch(/mar\s+10\s+nov\s+2026/);
  });

  it("AC6: un cliente nuevo ve la misma estructura con cifras en cero y las dos pestañas vacías", async () => {
    backend({
      visits: [],
      stats: customerStats({ total: 0, attended: 0, no_show: 0, last_visit_at: null }),
    });
    const { user } = await renderApp({ route: ROUTE });

    expect(await figures(await statsRegion())).toEqual({
      Citas: "0",
      Asistió: "0 de 0",
      "No asistió": "0",
      "Última visita": "—",
    });

    const history = await screen.findByRole("region", { name: "Citas" });
    // With nothing ahead the profile opens on the history, not on an empty tab.
    const past = await within(history).findByRole("tab", { name: "Pasadas" });
    expect(past.getAttribute("aria-selected")).toBe("true");
    expect(within(history).getByText("Sin citas pasadas.")).toBeTruthy();
    await user.click(within(history).getByRole("tab", { name: "Próximas" }));
    expect(within(history).getByText("Sin citas próximas.")).toBeTruthy();
  });

  it("AC7: Próximas solo muestra futuras y Pasadas agrupa por mes, de la más reciente a la más antigua", async () => {
    backend({
      visits: [
        past({
          id: "n",
          starts_at: "2026-11-10T18:00:00.000Z",
          services: [service("Corte de noviembre")],
        }),
        past({
          id: "d1",
          starts_at: "2026-12-04T18:00:00.000Z",
          services: [service("Corte de diciembre")],
        }),
        past({
          id: "d2",
          starts_at: "2026-12-20T18:00:00.000Z",
          services: [service("Peinado de diciembre")],
        }),
        visitFixture({
          id: "f",
          status: "confirmed",
          starts_at: "2027-01-15T16:00:00.000Z",
          services: [service("Cita futura")],
        }),
      ],
    });
    const { user } = await renderApp({ route: ROUTE });

    const history = await screen.findByRole("region", { name: "Citas" });
    const upcoming = await within(history).findByRole("tabpanel", { name: "Próximas" });
    expect(within(upcoming).getByText("Cita futura")).toBeTruthy();
    expect(within(upcoming).queryByText("Corte de noviembre")).toBeNull();

    await user.click(await within(history).findByRole("tab", { name: "Pasadas" }));
    const pastPanel = within(history).getByRole("tabpanel", { name: "Pasadas" });
    expect(
      within(pastPanel)
        .getAllByRole("heading", { level: 3 })
        .map((node) => node.textContent),
    ).toEqual(["diciembre de 2026", "noviembre de 2026"]);
    // One table per month: keep the body rows, drop each month's header row.
    const rows = within(pastPanel)
      .getAllByRole("row")
      .filter((row) => within(row).queryAllByRole("cell").length > 0);
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain("Peinado de diciembre");
    expect(rows[1]!.textContent).toContain("Corte de diciembre");
    expect(rows[2]!.textContent).toContain("Corte de noviembre");
  });

  it("una confirmada que ya pasó y una cancelada futura van las dos a Pasadas", async () => {
    backend({
      visits: [
        visitFixture({
          id: "c",
          status: "confirmed",
          starts_at: "2026-12-27T18:00:00.000Z",
          services: [service("Confirmada de ayer")],
        }),
        visitFixture({
          id: "x",
          status: "cancelled",
          starts_at: "2027-01-05T18:00:00.000Z",
          services: [service("Cancelada de enero")],
        }),
      ],
    });
    await renderApp({ route: ROUTE });

    const history = await screen.findByRole("region", { name: "Citas" });
    // Nothing ahead, so it opens on Pasadas with both.
    const pastPanel = await within(history).findByRole("tabpanel", { name: "Pasadas" });
    expect(within(pastPanel).getByText("Confirmada de ayer")).toBeTruthy();
    expect(within(pastPanel).getByText("Cancelada de enero")).toBeTruthy();
    expect(
      within(history).getByRole("tab", { name: "Próximas" }).getAttribute("aria-selected"),
    ).toBe("false");
  });

  it("las pestañas se recorren con las flechas", async () => {
    backend({
      visits: [
        past(),
        visitFixture({ id: "f", status: "confirmed", starts_at: "2027-01-15T16:00:00.000Z" }),
      ],
    });
    const { user } = await renderApp({ route: ROUTE });

    const history = await screen.findByRole("region", { name: "Citas" });
    const upcoming = await within(history).findByRole("tab", { name: "Próximas" });
    upcoming.focus();
    await user.keyboard("{ArrowRight}");

    expect(
      within(history).getByRole("tab", { name: "Pasadas" }).getAttribute("aria-selected"),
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

  it("el historial usa la fecha de la sucursal aunque el navegador esté en otra zona, con su estado", async () => {
    // 03:30 UTC del 2 de noviembre es el 1 de noviembre, 21:30, en Managua.
    backend({
      visits: [
        visitFixture({ status: "no_show", id: "0198f0a0-0000-7000-8000-00000000d002" }),
        visitFixture({ status: "cancelled", id: "0198f0a0-0000-7000-8000-00000000d003" }),
        visitFixture(),
      ],
    });
    const { user } = await renderApp({ route: ROUTE });

    const history = await screen.findByRole("region", { name: "Citas" });
    await user.click(await within(history).findByRole("tab", { name: "Pasadas" }));
    const pastPanel = within(history).getByRole("tabpanel", { name: "Pasadas" });
    const rows = within(pastPanel).getAllByRole("row");
    expect(within(rows[1]!).getByText("dom 1 nov 2026, 9:30 p. m.")).toBeTruthy();
    expect(within(rows[1]!).getByText("Corte de cabello")).toBeTruthy();
    expect(within(rows[1]!).getAllByText("Rosa Martínez").length).toBeGreaterThan(0);
    expect(
      rows.slice(1).map((row) => within(row).getAllByRole("cell").at(-1)!.textContent),
    ).toEqual(["No asistió", "Cancelada", "Completada"]);
    expect(within(history).getByText(/Solo las citas de Sucursal Centro/)).toBeTruthy();
  });

  it("sin el módulo de citas no pide cifras ni historial y lo explica", async () => {
    let statsCalls = 0;
    backend({ modules: [], onStats: () => (statsCalls += 1) });
    await renderApp({ route: ROUTE });

    expect(
      await screen.findByText("El historial de citas aparece cuando la empresa usa la agenda."),
    ).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Resumen de citas" })).toBeNull();
    expect(statsCalls).toBe(0);
  });

  it("sin permiso de citas no pide cifras y lo explica", async () => {
    let statsCalls = 0;
    backend({ permissions: [], onStats: () => (statsCalls += 1) });
    await renderApp({ route: ROUTE });

    expect(await screen.findByText("Su rol no incluye el historial de citas.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Resumen de citas" })).toBeNull();
    expect(statsCalls).toBe(0);
  });

  it("recordatorios: ningún consentimiento está registrado todavía", async () => {
    backend();
    await renderApp({ route: ROUTE });

    const reminders = await screen.findByRole("region", { name: "Recordatorios" });
    expect(within(reminders).getByText("Sin consentimiento registrado")).toBeTruthy();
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

  it("un cliente archivado lo dice y conserva su historial", async () => {
    backend({ customer: customerFixture({ archived_at: "2026-11-10T12:00:00.000Z" }) });
    const { user } = await renderApp({ route: ROUTE });

    expect(await screen.findByText("Archivado")).toBeTruthy();
    const history = await screen.findByRole("region", { name: "Citas" });
    await user.click(await within(history).findByRole("tab", { name: "Pasadas" }));
    expect(await within(history).findByText("Corte de cabello")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar datos" })).toBeNull();
  });
});

function service(name: string) {
  return { service_id: "0198f0a0-0000-7000-8000-00000000f001", name };
}
