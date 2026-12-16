import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CATALOG,
  MANAGER_PERMISSIONS,
  READER_PERMISSIONS,
  page,
} from "../../../test/catalog-backend";
import { branch, ids, meFixture, scheduleSlot, validationProblem } from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { phoneScreen } from "../../../test/screen-size";
import { rangeName } from "../../../test/schedule-blocks";
import { server, signedInBackend } from "../../../test/server";

const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const SCHEDULE = `${CATALOG}/appointments/branches/${ids.branchA}/schedule`;

function scheduleBackend(slots: ReturnType<typeof scheduleSlot>[], putResponse?: () => Response) {
  const state = { puts: [] as unknown[], slots };
  server.use(
    http.get(`${CATALOG}/branches`, () => HttpResponse.json(page([centro]))),
    http.get(SCHEDULE, () => HttpResponse.json({ data: state.slots })),
    http.put(SCHEDULE, async ({ request }) => {
      const body = (await request.json()) as {
        slots: Omit<ReturnType<typeof scheduleSlot>, "id">[];
      };
      state.puts.push(body);
      if (putResponse) return putResponse();
      state.slots = body.slots.map((slot, index) => ({ ...slot, id: `n${index}` }));
      return HttpResponse.json({ data: state.slots });
    }),
  );
  return state;
}

const asManager = (permissions = MANAGER_PERMISSIONS) =>
  signedInBackend({
    me: meFixture({ role: "company_manager", permissions }),
    branches: [centro],
  });

const asReceptionist = () =>
  signedInBackend({
    me: meFixture({ role: "receptionist", permissions: READER_PERMISSIONS }),
    branches: [centro],
  });

// Monday to Friday 8–12 and 13–18, Saturday 8–13, Sunday closed: 6 days, 50 hours.
const DESIGN_WEEK = [
  ...[1, 2, 3, 4, 5].flatMap((weekday) => [
    scheduleSlot(`a${weekday}`, weekday, "08:00", "12:00"),
    scheduleSlot(`b${weekday}`, weekday, "13:00", "18:00"),
  ]),
  scheduleSlot("sat", 6, "08:00", "13:00"),
];

const day = async (name: string) => screen.findByRole("group", { name });
// The field commits what is typed when it loses focus, as a person tabbing out of it.
const setTime = (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const edit = async (user: Awaited<ReturnType<typeof renderApp>>["user"]) =>
  user.click(await screen.findByRole("button", { name: "Editar horario" }));

describe("Horario de la sucursal", () => {
  it("sin franjas muestra el estado vacío 'Configure el horario…' junto al editor en lectura", async () => {
    asManager();
    scheduleBackend([]);
    await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    expect(
      await screen.findByRole("heading", {
        name: "Configure el horario: la sucursal está cerrada hasta entonces",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Horario de atención" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Editar horario" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar horario" })).toBeNull();
  });

  it("AC1: crea el lunes, lo copia a martes–viernes, guarda las cinco franjas y vuelve a lectura", async () => {
    asManager();
    const backend = scheduleBackend([]);
    const { user } = await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    await edit(user);
    await user.click(within(await day("Lunes")).getByRole("button", { name: "Agregar franja" }));
    await user.click(
      within(await day("Lunes")).getByRole("button", { name: "Copiar lunes a otros días" }),
    );
    const copy = await screen.findByRole("dialog", { name: "Copiar lunes a otros días" });
    for (const name of ["Martes", "Miércoles", "Jueves", "Viernes"]) {
      await user.click(within(copy).getByRole("checkbox", { name }));
    }
    await user.click(within(copy).getByRole("button", { name: "Copiar" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    await waitFor(() => expect(backend.puts).toHaveLength(1));
    expect(backend.puts[0]).toEqual({
      slots: [1, 2, 3, 4, 5].map((weekday) => ({
        weekday,
        starts_at_local: "09:00",
        ends_at_local: "13:00",
      })),
    });
    // The saved week is what the read view shows, and the edit affordance is back.
    expect(await screen.findByRole("button", { name: "Editar horario" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar horario" })).toBeNull();
  });

  it("AC2: un solape en el cliente marca el día y NO se envía ninguna petición PUT", async () => {
    asManager();
    const backend = scheduleBackend([
      scheduleSlot("a", 1, "09:00", "13:00"),
      scheduleSlot("b", 1, "12:00", "15:00"),
    ]);
    const { user } = await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    await edit(user);
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Lunes: Esta franja se cruza con otra del mismo día.",
    );
    expect(backend.puts).toHaveLength(0);
  });

  it("un 422 slots/overlap del servidor se muestra en el editor", async () => {
    asManager();
    scheduleBackend([scheduleSlot("a", 1, "09:00", "13:00")], () =>
      HttpResponse.json(validationProblem("slots", "overlap", "las franjas se solapan"), {
        status: 422,
      }),
    );
    const { user } = await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    await edit(user);
    fireEvent.click(await screen.findByRole("button", { name: rangeName("09:00", "13:00") }));
    const popover = await screen.findByRole("dialog", { name: "Editar franja" });
    setTime(within(popover).getByLabelText("Hasta"), "14:00");
    await user.click(within(popover).getByRole("button", { name: "Listo" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect((await screen.findByRole("alert")).textContent).toContain("las franjas se solapan");
  });

  it("guardar sin franjas exige confirmar el cierre y entonces envía slots: []", async () => {
    asManager();
    const backend = scheduleBackend([scheduleSlot("a", 1, "09:00", "13:00")]);
    const { user } = await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    await edit(user);
    fireEvent.click(await screen.findByRole("button", { name: rangeName("09:00", "13:00") }));
    const popover = await screen.findByRole("dialog", { name: "Editar franja" });
    await user.click(within(popover).getByRole("button", { name: "Quitar franja" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));
    expect(backend.puts).toHaveLength(0);
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Dejar cerrada" }),
    );

    await waitFor(() => expect(backend.puts).toEqual([{ slots: [] }]));
  });

  it("sin appointments.schedule.manage el horario es de solo lectura (gate)", async () => {
    asManager(READER_PERMISSIONS);
    scheduleBackend([scheduleSlot("a", 1, "09:00", "13:00")]);
    await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    const monday = await day("Lunes");
    expect(await within(monday).findByText("4 h · 1 franja")).toBeTruthy();
    expect(await screen.findByRole("button", { name: rangeName("09:00", "13:00") })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar horario" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Guardar horario" })).toBeNull();
    expect(screen.queryByLabelText("Desde")).toBeNull();
  });

  it("una sucursal que no es de la empresa da 'no encontrada' y no pide su horario (adversarial)", async () => {
    asManager();
    scheduleBackend([]);
    await renderApp({ route: "/branches/0198f0a0-0000-7000-8000-0000000000ff/schedule" });

    expect(await screen.findByRole("heading", { name: "No encontramos esta página" })).toBeTruthy();
  });

  it("un 403 al leer el horario lleva a la pantalla de permiso, no a una página vacía", async () => {
    asManager();
    scheduleBackend([]);
    server.use(
      http.get(SCHEDULE, () =>
        HttpResponse.json(
          { status: 403, code: "access.forbidden", title: "Forbidden" },
          { status: 403 },
        ),
      ),
    );
    await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    expect(
      await screen.findByRole("heading", { name: "No tiene permiso para ver esto" }),
    ).toBeTruthy();
  });

  describe("fiel al diseño", () => {
    it("AC4: el gerente ve la miga, el título, la zona, el total de la semana y «Editar horario»", async () => {
      asManager();
      scheduleBackend(DESIGN_WEEK);
      await renderApp({ route: `/branches/${ids.branchA}/schedule` });

      expect(
        await screen.findByRole("heading", { level: 1, name: "Horario de atención" }),
      ).toBeTruthy();
      const trail = screen.getByRole("navigation", { name: "Ruta" });
      expect(within(trail).getByRole("link", { name: "Sucursales" }).getAttribute("href")).toBe(
        "/branches",
      );
      expect(within(trail).getByText("Sucursal Centro")).toBeTruthy();
      expect(screen.getByText("Hora de Managua (UTC\u22126)")).toBeTruthy();
      expect(await screen.findByText("6 días · 50 h por semana")).toBeTruthy();
      expect(await screen.findByRole("button", { name: "Editar horario" })).toBeTruthy();
      expect(screen.queryByText("Volver a sucursales")).toBeNull();
      expect(screen.queryByText("Solo lectura")).toBeNull();
    });

    it("AC5: la grilla en lectura resume cada día, pinta el domingo como banda «Cerrado» y lleva leyenda", async () => {
      asManager();
      scheduleBackend(DESIGN_WEEK);
      await renderApp({ route: `/branches/${ids.branchA}/schedule` });

      const monday = await day("Lunes");
      expect(within(monday).getByText("9 h · 2 franjas")).toBeTruthy();
      expect(within(await day("Sábado")).getByText("5 h · 1 franja")).toBeTruthy();
      expect(within(await day("Domingo")).getByText("Cerrado")).toBeTruthy();
      const first = (
        await screen.findAllByRole("button", { name: rangeName("08:00", "12:00") })
      )[0]!;
      expect(first.getAttribute("aria-label")).toMatch(/^Lunes, /);
      expect(within(first).getByText("8:00 – 12:00 p. m.")).toBeTruthy();
      expect(within(first).getByText("4 h")).toBeTruthy();
      expect(document.querySelectorAll('[data-slot="schedule-closed"]')).toHaveLength(1);
      expect(screen.getByTestId("schedule-axis").querySelector("[data-hour]")!.textContent).toMatch(
        /^6\sa\.\sm\.$/,
      );
      expect(screen.queryByText(/^lunes/)).toBeNull();
      expect(screen.getByRole("list", { name: "Leyenda" })).toBeTruthy();
    });

    it("AC7: la recepción ve «Solo lectura» y no «Editar horario»", async () => {
      asReceptionist();
      scheduleBackend(DESIGN_WEEK);
      await renderApp({ route: `/branches/${ids.branchA}/schedule` });

      expect(await screen.findByText("Solo lectura")).toBeTruthy();
      await day("Lunes");
      expect(screen.queryByRole("button", { name: "Editar horario" })).toBeNull();
      expect(screen.queryByRole("switch")).toBeNull();
    });

    it("AC9: apagar el sábado, copiar el lunes a lunes–viernes y guardar envía esa semana y vuelve a lectura", async () => {
      asManager();
      const backend = scheduleBackend([
        scheduleSlot("m1", 1, "08:00", "12:00"),
        scheduleSlot("m2", 1, "13:00", "18:00"),
        scheduleSlot("t1", 2, "09:00", "11:00"),
        scheduleSlot("sat", 6, "08:00", "13:00"),
      ]);
      const { user } = await renderApp({ route: `/branches/${ids.branchA}/schedule` });

      await edit(user);
      await user.click(screen.getByRole("switch", { name: "Abierto el sábado" }));
      await user.click(screen.getByRole("button", { name: "Copiar lunes a lunes–viernes" }));
      expect(screen.getByText("Cambios sin guardar")).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "Guardar horario" }));

      await waitFor(() => expect(backend.puts).toHaveLength(1));
      expect(backend.puts[0]).toEqual({
        slots: [1, 2, 3, 4, 5].flatMap((weekday) => [
          { weekday, starts_at_local: "08:00", ends_at_local: "12:00" },
          { weekday, starts_at_local: "13:00", ends_at_local: "18:00" },
        ]),
      });
      expect(await screen.findByRole("button", { name: "Editar horario" })).toBeTruthy();
      expect(screen.queryByRole("switch")).toBeNull();
      expect(within(await day("Sábado")).getByText("Cerrado")).toBeTruthy();
      await waitFor(() =>
        expect(document.querySelectorAll('[data-slot="schedule-closed"]')).toHaveLength(2),
      );
    });
  });
});

describe("Horario de la sucursal en el celular (360 px)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("es la lista por día a pantalla completa, sin rejilla, con el total de la semana", async () => {
    phoneScreen();
    asManager();
    scheduleBackend(DESIGN_WEEK);
    await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    const screenForm = await screen.findByRole("dialog", { name: "Horario de atención" });
    expect(screenForm.getAttribute("data-slot")).toBe("form-screen");
    expect(screen.queryByRole("grid")).toBeNull();
    expect(within(screenForm).getByText("6 días · 50 h por semana")).toBeTruthy();
    expect(
      within(await day("Lunes")).getAllByRole("button", { name: /^Editar la franja del lunes/ }),
    ).toHaveLength(2);
  });

  it("cambiar una franja en su hoja y «Guardar horario» envía el PUT y vuelve al detalle", async () => {
    phoneScreen();
    asManager();
    const backend = scheduleBackend(DESIGN_WEEK);
    const { user, app } = await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    const [first] = within(await day("Sábado")).getAllByRole("button", {
      name: /^Editar la franja del sábado/,
    });
    await user.click(first!);
    const sheet = await screen.findByRole("dialog", { name: "Franja del sábado" });
    setTime(within(sheet).getByRole("combobox", { name: "Hasta" }), "12:00");
    await user.click(within(sheet).getByRole("button", { name: "Listo" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    await waitFor(() => expect(backend.puts).toHaveLength(1));
    expect((backend.puts[0] as { slots: unknown[] }).slots).toContainEqual({
      weekday: 6,
      starts_at_local: "08:00",
      ends_at_local: "12:00",
    });
    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe(`/branches/${ids.branchA}`),
    );
  });

  it("sin appointments.schedule.manage muestra la semana sin editar", async () => {
    phoneScreen();
    asReceptionist();
    scheduleBackend(DESIGN_WEEK);
    await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    expect(await day("Lunes")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar horario" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Editar la franja/ })).toBeNull();
  });
});

describe("Horario de la sucursal en la computadora (1280 px)", () => {
  it("sigue la rejilla de siempre", async () => {
    asManager();
    scheduleBackend(DESIGN_WEEK);
    await renderApp({ route: `/branches/${ids.branchA}/schedule` });

    expect(await screen.findByRole("button", { name: "Editar horario" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Horario de atención" })).toBeNull();
  });
});
