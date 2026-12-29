import { act, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BRANCH_MANAGER_PERMISSIONS,
  CATALOG,
  MANAGER_PERMISSIONS,
  page,
} from "../../../test/catalog-backend";
import {
  API,
  branch,
  ids,
  meFixture,
  problem,
  scheduleSlot,
  validationProblem,
} from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { phoneScreen, rotatingScreen } from "../../../test/screen-size";
import { server, signedInBackend } from "../../../test/server";

const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const norte = branch(ids.branchA2, ids.companyA, "Sucursal Norte");

function branchesBackend({
  schedules = {} as Record<string, unknown[]>,
  forbiddenSchedule = [] as string[],
} = {}) {
  const state = {
    created: [] as unknown[],
    patched: [] as Array<{ id: string; body: unknown }>,
    schedulePuts: [] as Array<{ id: string; body: unknown }>,
    branches: [centro, norte],
  };
  server.use(
    http.get(`${CATALOG}/branches`, () => HttpResponse.json(page(state.branches))),
    http.post(`${CATALOG}/branches`, async ({ request }) => {
      const body = (await request.json()) as {
        name: string;
        time_zone: string;
        address?: string;
        phone_e164?: string;
      };
      state.created.push(body);
      const created = {
        ...branch("0198f0a0-0000-7000-8000-00000000ab01", ids.companyA, body.name),
        time_zone: body.time_zone,
        address: body.address ?? null,
        phone_e164: body.phone_e164 ?? null,
      };
      state.branches = [...state.branches, created];
      return HttpResponse.json({ data: created }, { status: 201 });
    }),
    http.patch(`${CATALOG}/branches/:id`, async ({ request, params }) => {
      const id = String(params.id);
      const body = (await request.json()) as Record<string, string | null>;
      state.patched.push({ id, body });
      state.branches = state.branches.map((item) => (item.id === id ? { ...item, ...body } : item));
      return HttpResponse.json({ data: state.branches.find((item) => item.id === id) });
    }),
    http.put(`${CATALOG}/appointments/branches/:branchId/schedule`, async ({ request, params }) => {
      const body = (await request.json()) as { slots: unknown[] };
      state.schedulePuts.push({ id: String(params.branchId), body });
      schedules[String(params.branchId)] = body.slots;
      return HttpResponse.json({ data: body.slots });
    }),
    http.get(`${CATALOG}/appointments/branches/:branchId/schedule`, ({ params }) => {
      const id = String(params.branchId);
      if (forbiddenSchedule.includes(id)) {
        return HttpResponse.json(problem(404, "resource.not_found", "No encontrado"), {
          status: 404,
        });
      }
      return HttpResponse.json({ data: schedules[id] ?? [] });
    }),
  );
  return state;
}

const asManager = (extra: Parameters<typeof meFixture>[0] = {}) =>
  signedInBackend({
    me: meFixture({ role: "company_manager", permissions: MANAGER_PERMISSIONS, ...extra }),
    branches: [centro, norte],
  });

describe("Sucursales", () => {
  it("lista las sucursales con su estado de horario: con horario o cerrada", async () => {
    asManager();
    branchesBackend({ schedules: { [ids.branchA]: [scheduleSlot("x", 1, "09:00", "17:00")] } });
    await renderApp({ route: "/branches" });

    const centroRow = await screen.findByRole("row", { name: /Sucursal Centro/ });
    const norteRow = screen.getByRole("row", { name: /Sucursal Norte/ });
    await waitFor(() => expect(within(centroRow).getByText("Con horario")).toBeTruthy());
    expect(within(norteRow).getByText("Cerrada: sin horario")).toBeTruthy();
    expect(within(centroRow).getByText("America/Managua")).toBeTruthy();
    expect(
      within(norteRow)
        .getByRole("link", { name: "Horario de Sucursal Norte" })
        .getAttribute("href"),
    ).toBe(`/branches/${ids.branchA2}/schedule`);
  });

  it("sin permiso para leer el horario de una sucursal (404) la lista sigue en pie y no inventa el estado", async () => {
    asManager();
    branchesBackend({ forbiddenSchedule: [ids.branchA2] });
    await renderApp({ route: "/branches" });

    const norteRow = await screen.findByRole("row", { name: /Sucursal Norte/ });
    await waitFor(() =>
      expect(
        within(screen.getByRole("row", { name: /Sucursal Centro/ })).getByText(
          "Cerrada: sin horario",
        ),
      ).toBeTruthy(),
    );
    expect(within(norteRow).queryByText("Cerrada: sin horario")).toBeNull();
    expect(within(norteRow).queryByText("Con horario")).toBeNull();
  });

  it("sin platform.branch.create no hay botón 'Nueva sucursal' (gate)", async () => {
    signedInBackend({
      me: meFixture({ role: "receptionist", permissions: BRANCH_MANAGER_PERMISSIONS }),
      branches: [centro],
    });
    branchesBackend();
    await renderApp({ route: "/branches" });

    await screen.findByRole("row", { name: /Sucursal Centro/ });
    expect(screen.queryByRole("button", { name: "Nueva sucursal" })).toBeNull();
  });

  it("AC3: «Nueva sucursal» abre el modal de dos pasos: un POST, «Atrás» edita la misma con PATCH y el paso 2 guarda el horario", async () => {
    asManager();
    const backend = branchesBackend();
    const { user, app } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    expect(form.getAttribute("data-slot")).not.toBe("form-screen");
    expect(within(form).getByRole("list", { name: "Pasos" })).toBeTruthy();
    // The footer says what is missing before it says where the flow stands.
    expect(within(form).getByText("Falta: el nombre.")).toBeTruthy();
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    expect(within(form).getByText("Paso 1 de 2")).toBeTruthy();
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));

    await waitFor(() =>
      expect(backend.created).toEqual([{ name: "Granada", time_zone: "America/Managua" }]),
    );
    await within(form).findByText("Paso 2 de 2 · Abre 0 días a la semana");
    await user.click(within(form).getByRole("button", { name: "Atrás" }));
    await within(form).findByText("Paso 1 de 2");
    await user.clear(within(form).getByLabelText("Nombre"));
    await user.type(within(form).getByLabelText("Nombre"), "Granada Centro");
    await user.click(within(form).getByRole("button", { name: "Guardar y seguir con el horario" }));
    await waitFor(() => expect(backend.patched).toHaveLength(1));
    expect(backend.patched[0]).toMatchObject({
      id: "0198f0a0-0000-7000-8000-00000000ab01",
      body: { name: "Granada Centro" },
    });
    expect(backend.created).toHaveLength(1);

    await within(form).findByText("Paso 2 de 2 · Abre 0 días a la semana");
    await user.click(within(form).getByRole("button", { name: "Lun–vie 9:00 – 6:00" }));
    expect(within(form).getByText("Paso 2 de 2 · Abre 5 días a la semana")).toBeTruthy();
    await user.click(within(form).getByRole("button", { name: "Guardar horario" }));
    await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
    expect(backend.schedulePuts[0]!.id).toBe("0198f0a0-0000-7000-8000-00000000ab01");
    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe(
        "/branches/0198f0a0-0000-7000-8000-00000000ab01",
      ),
    );
  });

  it("en el paso 2, «Copiar el lunes a los días hábiles» copia las horas del lunes de martes a viernes con un clic", async () => {
    asManager();
    const backend = branchesBackend();
    const { user } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));
    await within(form).findByText("Paso 2 de 2 · Abre 0 días a la semana");

    const copy = within(form).getByRole("button", { name: "Copiar el lunes a los días hábiles" });
    expect((copy as HTMLButtonElement).disabled).toBe(true);
    await user.click(within(form).getByRole("switch", { name: "Atiende el lunes" }));
    await within(form).findByText("Paso 2 de 2 · Abre 1 día a la semana");
    await user.click(copy);
    await within(form).findByText("Paso 2 de 2 · Abre 5 días a la semana");
    // The day picker stays for any other choice of days.
    expect(within(form).getByRole("button", { name: "Copiar el lunes a…" })).toBeTruthy();

    await user.click(within(form).getByRole("button", { name: "Guardar horario" }));
    await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
    const slots = (
      backend.schedulePuts[0]!.body as {
        slots: Array<{ weekday: number; starts_at_local: string; ends_at_local: string }>;
      }
    ).slots;
    const monday = slots.find((slot) => slot.weekday === 1)!;
    expect(slots.map((slot) => slot.weekday)).toEqual([1, 2, 3, 4, 5]);
    for (const slot of slots) {
      expect([slot.starts_at_local, slot.ends_at_local]).toEqual([
        monday.starts_at_local,
        monday.ends_at_local,
      ]);
    }
  });

  it("cerrar el modal en el paso 2 deja la sucursal creada y «Cerrada: sin horario» en la tabla", async () => {
    asManager();
    const backend = branchesBackend();
    const { user } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));
    await within(form).findByText("Paso 2 de 2 · Abre 0 días a la semana");
    await user.click(within(form).getAllByRole("button", { name: "Cerrar" })[0]!);

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Nueva sucursal" })).toBeNull(),
    );
    // The new branch's record opens over the list.
    const record = await screen.findByRole("dialog", { name: "Granada" });
    await user.click(within(record).getByRole("button", { name: "Cerrar" }));
    const row = await screen.findByRole("row", { name: /Granada/ });
    await waitFor(() => expect(within(row).getByText("Cerrada: sin horario")).toBeTruthy());
    expect(backend.schedulePuts).toEqual([]);
    expect(backend.created).toHaveLength(1);
  });

  it("la tabla muestra la dirección de cada sucursal, o «—» si no tiene", async () => {
    asManager();
    const backend = branchesBackend();
    backend.branches = [{ ...centro, address: "Del semáforo de la Rotonda 2 c. al sur" }, norte];
    await renderApp({ route: "/branches" });

    expect(await screen.findByRole("columnheader", { name: "Dirección" })).toBeTruthy();
    const centroRow = await screen.findByRole("row", { name: /Sucursal Centro/ });
    expect(within(centroRow).getByText("Del semáforo de la Rotonda 2 c. al sur")).toBeTruthy();
    expect(within(screen.getByRole("row", { name: /Sucursal Norte/ })).getByText("—")).toBeTruthy();
  });

  it("el formulario de alta propone la zona horaria de la sucursal en contexto", async () => {
    signedInBackend({
      me: meFixture({
        role: "company_manager",
        permissions: MANAGER_PERMISSIONS,
        branch: { ...centro, time_zone: "America/Costa_Rica" },
      }),
      branches: [centro],
    });
    branchesBackend();
    const { user } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));

    expect((await screen.findByRole("combobox", { name: "Zona horaria" })).textContent).toContain(
      "America/Costa_Rica",
    );
  });

  it("un 422 de la API se muestra en el formulario y no navega", async () => {
    asManager();
    branchesBackend();
    server.use(
      http.post(`${CATALOG}/branches`, () =>
        HttpResponse.json(
          validationProblem("name", "taken", "ya existe una sucursal con ese nombre"),
          { status: 422 },
        ),
      ),
    );
    const { user, app } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "Centro");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));

    expect(await within(form).findByText("ya existe una sucursal con ese nombre")).toBeTruthy();
    expect(within(form).getByText("Paso 1 de 2")).toBeTruthy();
    expect(app.router.state.location.pathname).toBe("/branches");
  });
});

const EDITOR_PERMISSIONS = [...MANAGER_PERMISSIONS, "platform.branch.update"];
const centroFull = {
  ...centro,
  address: "De la Rotonda El Güegüense, 2 c. al sur",
  phone_e164: "+50522701234",
};
// Monday to Friday 9:00–13:00 and 14:00–18:00, Saturday morning.
const centroWeek = [
  ...[1, 2, 3, 4, 5].flatMap((day) => [
    scheduleSlot(`m${day}`, day, "09:00", "13:00"),
    scheduleSlot(`a${day}`, day, "14:00", "18:00"),
  ]),
  scheduleSlot("s6", 6, "09:00", "13:00"),
];

function editorBackend(permissions = EDITOR_PERMISSIONS) {
  signedInBackend({
    me: meFixture({ role: "company_manager", permissions }),
    branches: [centroFull, norte],
  });
  const backend = branchesBackend({ schedules: { [ids.branchA]: centroWeek } });
  backend.branches = [centroFull, norte];
  return backend;
}

describe("Sucursales en el celular (360 px)", () => {
  // Monday 2026-11-16, 10:00 a. m. in Managua.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-16T16:00:00.000Z") });
    phoneScreen();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("tarjetas con nombre, estado, dirección y horario de hoy; sin tabla", async () => {
    editorBackend();
    await renderApp({ route: "/branches" });

    const list = await screen.findByRole("list", { name: "Sucursales" });
    expect(screen.queryByRole("table")).toBeNull();
    const centroCard = within(list).getByRole("button", { name: /^Sucursal Centro/ });
    await waitFor(() => expect(within(centroCard).getByText("Abierta")).toBeTruthy());
    expect(within(centroCard).getByText("De la Rotonda El Güegüense, 2 c. al sur")).toBeTruthy();
    expect(within(centroCard).getByText(/^Hoy de 9:00/)).toBeTruthy();
    const norteCard = within(list).getByRole("button", { name: /^Sucursal Norte/ });
    expect(within(norteCard).getByText("Cerrada")).toBeTruthy();
    expect(within(norteCard).getByText("Sin dirección")).toBeTruthy();
    expect(within(norteCard).getByText("Sin horario: no recibe citas")).toBeTruthy();
  });

  it("la tarjeta abre el detalle en /branches/:id con horario, contacto y el «Atrás» vuelve", async () => {
    editorBackend();
    const { user, app } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: /^Sucursal Centro/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Sucursal Centro" })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe(`/branches/${ids.branchA}`);
    expect(await screen.findByText("Abierta ahora · cierra a las 1:00 p. m.")).toBeTruthy();
    const hours = screen.getByRole("region", { name: "Horario de atención" });
    expect(within(hours).getByText("6 días · 44 h")).toBeTruthy();
    const contact = screen.getByRole("region", { name: "Contacto" });
    expect(within(contact).getByText("+505 2270 1234")).toBeTruthy();

    await app.router.navigate(-1);
    expect(await screen.findByRole("list", { name: "Sucursales" })).toBeTruthy();
  });

  it("el horario abierto desde el detalle y el detalle se cierran volviendo atrás en el historial", async () => {
    editorBackend();
    const { user, app } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: /^Sucursal Centro/ }));
    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    const hours = await screen.findByRole("dialog", { name: "Horario de atención" });
    await user.click(within(hours).getAllByRole("button", { name: "Cerrar" })[0]!);

    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe(`/branches/${ids.branchA}`),
    );
    expect(app.router.state.historyAction).toBe("POP");
    await user.click(await screen.findByRole("button", { name: "Volver a la lista" }));
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/branches"));
    expect(app.router.state.historyAction).toBe("POP");
  });

  it("tras crear, cerrar el detalle de la sucursal nueva vuelve atrás a la lista", async () => {
    editorBackend();
    const { user, app } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));
    await within(form).findByText("Paso 2 de 2");
    await user.click(within(form).getAllByRole("button", { name: "Cerrar" })[0]!);

    await screen.findByRole("heading", { level: 1, name: "Granada" });
    await user.click(screen.getByRole("button", { name: "Volver a la lista" }));
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/branches"));
    expect(app.router.state.historyAction).toBe("POP");
  });

  it("alta en dos pasos: crea con dirección y teléfono y guarda el horario del atajo", async () => {
    const backend = editorBackend();
    const { user, app } = await renderApp({ route: "/branches" });

    const fab = await screen.findByRole("button", { name: "Nueva sucursal" });
    expect(fab.getAttribute("data-slot")).toBe("catalog-fab");
    await user.click(fab);
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    expect(within(form).getByText("Paso 1 de 2")).toBeTruthy();
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    await user.type(within(form).getByLabelText(/^Dirección/), "Calle La Calzada");
    await user.type(within(form).getByLabelText(/^Teléfono/), "2270 1234");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));

    await waitFor(() =>
      expect(backend.created).toEqual([
        {
          name: "Granada",
          time_zone: "America/Managua",
          address: "Calle La Calzada",
          phone_e164: "+50522701234",
        },
      ]),
    );
    const step2 = await screen.findByText("Paso 2 de 2");
    const dialog = step2.closest<HTMLElement>("[role=dialog]")!;
    await user.click(within(dialog).getByRole("button", { name: "Lun–vie 9:00 – 6:00" }));
    expect(within(dialog).getByText("5 días · 45 h por semana")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Guardar horario" }));

    await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
    expect(backend.schedulePuts[0]!.body).toEqual({
      slots: [1, 2, 3, 4, 5].map((weekday) => ({
        weekday,
        starts_at_local: "09:00",
        ends_at_local: "18:00",
      })),
    });
    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe(
        "/branches/0198f0a0-0000-7000-8000-00000000ab01",
      ),
    );
  });

  it("volver a los datos tras crear muestra la sucursal creada, sin zona, y la semana sigue al regresar", async () => {
    const backend = editorBackend();
    const { user } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    await user.type(within(form).getByLabelText(/^Dirección/), "Calle La Calzada");
    await user.type(within(form).getByLabelText(/^Teléfono/), "2270 1234");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));
    await within(form).findByText("Paso 2 de 2");
    await user.click(within(form).getByRole("button", { name: "Lun–vie 9:00 – 6:00" }));
    await user.click(within(form).getByRole("button", { name: "Atrás" }));

    await within(form).findByText("Paso 1 de 2");
    expect(within(form).getByLabelText<HTMLInputElement>("Nombre").value).toBe("Granada");
    expect(within(form).getByLabelText<HTMLInputElement>(/^Dirección/).value).toBe(
      "Calle La Calzada",
    );
    expect(within(form).getByLabelText<HTMLInputElement>(/^Teléfono/).value).toBe("2270 1234");
    expect(within(form).queryByLabelText("Zona horaria")).toBeNull();
    await user.clear(within(form).getByLabelText("Nombre"));
    await user.type(within(form).getByLabelText("Nombre"), "Granada Centro");
    await user.click(within(form).getByRole("button", { name: "Guardar y seguir con el horario" }));

    await waitFor(() =>
      expect(backend.patched).toEqual([
        {
          id: "0198f0a0-0000-7000-8000-00000000ab01",
          body: {
            name: "Granada Centro",
            address: "Calle La Calzada",
            phone_e164: "+50522701234",
          },
        },
      ]),
    );
    await within(form).findByText("Paso 2 de 2");
    expect(within(form).getByText("5 días · 45 h por semana")).toBeTruthy();
    expect(backend.created).toHaveLength(1);
  });

  it("sin sucursales, el estado vacío ofrece «Nueva sucursal» y abre la misma alta", async () => {
    const backend = editorBackend();
    backend.branches = [];
    const { user } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    expect(within(form).getByText("Paso 1 de 2")).toBeTruthy();
  });

  it("una tableta que gira a computadora a mitad del alta sigue en la misma alta, con la semana dibujada", async () => {
    vi.restoreAllMocks();
    const screenSize = rotatingScreen();
    const backend = editorBackend();
    const { user } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));
    await within(form).findByText("Paso 2 de 2");
    await user.click(within(form).getByRole("button", { name: "Lun–vie 9:00 – 6:00" }));
    act(() => screenSize.toComputer());

    const still = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    expect(within(still).getByText("Paso 2 de 2")).toBeTruthy();
    expect(within(still).getByText("5 días · 45 h por semana")).toBeTruthy();
    expect(backend.created).toHaveLength(1);
  });

  it("cerrar el alta sin haber escrito nada no pide confirmar; con datos escritos, sí", async () => {
    editorBackend();
    const { user } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    let form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.click(within(form).getAllByRole("button", { name: "Cerrar" })[0]!);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Nueva sucursal" })).toBeNull(),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Nueva sucursal" }));
    form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    await user.click(within(form).getAllByRole("button", { name: "Cerrar" })[0]!);
    expect(await screen.findByRole("alertdialog", { name: "¿Salir sin guardar?" })).toBeTruthy();
  });

  it("un teléfono inválido se marca en su campo y no envía nada", async () => {
    const backend = editorBackend();
    const { user } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    await user.type(within(form).getByLabelText(/^Teléfono/), "12");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));

    expect(await within(form).findByText("Escriba un teléfono de 8 dígitos.")).toBeTruthy();
    expect(backend.created).toEqual([]);
  });

  it("«Editar datos» envía el PATCH con nombre, dirección y teléfono", async () => {
    const backend = editorBackend();
    const { user } = await renderApp({ route: `/branches/${ids.branchA}` });

    await user.click(await screen.findByRole("button", { name: "Editar datos" }));
    const form = await screen.findByRole("dialog", { name: "Datos de la sucursal" });
    expect(form.getAttribute("data-slot")).toBe("form-screen");
    expect(within(form).queryByRole("combobox", { name: "Zona horaria" })).toBeNull();
    const phone = within(form).getByLabelText(/^Teléfono/);
    await user.clear(phone);
    await user.type(phone, "8888 7777");
    await user.clear(within(form).getByLabelText(/^Dirección/));
    await user.click(within(form).getByRole("button", { name: "Guardar datos" }));

    await waitFor(() =>
      expect(backend.patched).toEqual([
        {
          id: ids.branchA,
          body: { name: "Sucursal Centro", address: null, phone_e164: "+50588887777" },
        },
      ]),
    );
  });

  it("guardar los datos vuelve a leer el contexto, que lleva el nombre de la sucursal en uso", async () => {
    const backend = editorBackend();
    const { user } = await renderApp({ route: `/branches/${ids.branchA}?form=edit` });
    const form = await screen.findByRole("dialog", { name: "Datos de la sucursal" });
    await user.clear(within(form).getByLabelText("Nombre"));
    await user.type(within(form).getByLabelText("Nombre"), "Sucursal Central");
    await waitFor(() => expect(backend.patched).toEqual([]));
    const meReads: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (new URL(request.url).pathname === "/api/v1/me") meReads.push(request.url);
    });
    await user.click(within(form).getByRole("button", { name: "Guardar datos" }));

    await waitFor(() => expect(backend.patched).toHaveLength(1));
    await waitFor(() => expect(meReads.length).toBeGreaterThan(0));
    server.events.removeAllListeners();
  });

  it("sin platform.branch.update el detalle no ofrece «Editar datos»", async () => {
    editorBackend(MANAGER_PERMISSIONS);
    await renderApp({ route: `/branches/${ids.branchA}` });

    await screen.findByRole("heading", { level: 1, name: "Sucursal Centro" });
    expect(screen.queryByRole("button", { name: "Editar datos" })).toBeNull();
    expect(screen.getByRole("button", { name: "Editar horario" })).toBeTruthy();
  });
});

describe("Sucursales en la computadora (1280 px)", () => {
  it("con la ficha abierta, «Nueva sucursal» por enlace abre solo el alta, sin superponer dos modales", async () => {
    editorBackend();
    const { app } = await renderApp({ route: `/branches/${ids.branchA}` });

    await screen.findByRole("dialog", { name: "Sucursal Centro" });
    // The record is modal: the page's «Nueva sucursal» is out of reach until it closes.
    expect(screen.queryByRole("button", { name: "Nueva sucursal" })).toBeNull();
    await app.router.navigate("/branches?form=new");

    expect(await screen.findByRole("dialog", { name: "Nueva sucursal" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Sucursal Centro" })).toBeNull();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(app.router.state.location.pathname).toBe("/branches");
  });

  it("tras crear, el «Atrás» del navegador desde la sucursal creada vuelve a la lista sin reabrir el alta", async () => {
    editorBackend();
    const { user, app } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "Granada");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));
    await within(form).findByText("Paso 2 de 2 · Abre 0 días a la semana");
    await user.click(within(form).getAllByRole("button", { name: "Cerrar" })[0]!);
    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe(
        "/branches/0198f0a0-0000-7000-8000-00000000ab01",
      ),
    );

    await app.router.navigate(-1);
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/branches"));
    expect(app.router.state.location.search).toBe("");
    expect(screen.queryByRole("dialog", { name: "Nueva sucursal" })).toBeNull();
  });

  it("la tabla no cambia; el nombre abre la tarjeta flotante y «Editar datos» el modal", async () => {
    const backend = editorBackend();
    const { user, app } = await renderApp({ route: "/branches" });

    const row = await screen.findByRole("row", { name: /Sucursal Centro/ });
    await user.click(within(row).getByRole("button", { name: "Ver Sucursal Centro" }));
    const card = await screen.findByRole("dialog", { name: "Sucursal Centro" });
    expect(app.router.state.location.pathname).toBe(`/branches/${ids.branchA}`);
    expect(within(card).getByRole("region", { name: "Contacto" })).toBeTruthy();

    await user.click(within(card).getByRole("button", { name: "Editar datos" }));
    const form = await screen.findByRole("dialog", { name: "Datos de la sucursal" });
    expect(form.getAttribute("data-slot")).not.toBe("form-screen");
    await user.clear(within(form).getByLabelText("Nombre"));
    await user.type(within(form).getByLabelText("Nombre"), "Centro Histórico");
    await user.click(within(form).getByRole("button", { name: "Guardar datos" }));

    await waitFor(() => expect(backend.patched).toHaveLength(1));
    expect(backend.patched[0]!.body).toMatchObject({ name: "Centro Histórico" });
  });

  it("el modal de alta pide dirección y teléfono opcionales", async () => {
    const backend = editorBackend();
    const { user } = await renderApp({ route: "/branches" });

    await user.click(await screen.findByRole("button", { name: "Nueva sucursal" }));
    const form = await screen.findByRole("dialog", { name: "Nueva sucursal" });
    await user.type(within(form).getByLabelText("Nombre"), "León");
    await user.type(within(form).getByLabelText(/^Teléfono/), "+50688887777");
    await user.click(within(form).getByRole("button", { name: "Crear y seguir con el horario" }));

    await waitFor(() =>
      expect(backend.created).toEqual([
        { name: "León", time_zone: "America/Managua", phone_e164: "+50688887777" },
      ]),
    );
  });
});

void API;
