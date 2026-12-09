import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RECEPTION_PERMISSIONS,
  agendaAppointment,
  agendaBackend,
} from "../../../../../test/agenda-backend";
import {
  branch,
  ids,
  meFixture,
  problem,
  validationProblem,
} from "../../../../../test/fixtures";
import { renderApp } from "../../../../../test/render-app";
import { server, signedInBackend } from "../../../../../test/server";

const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
// Tuesday 2026-11-17, 10:00 in Managua; the agenda is open on Wednesday.
const NOW = new Date("2026-11-17T16:00:00.000Z");
const route = "/agenda?date=2026-11-18";
const ana = { id: "c1", full_name: "Ana Ruiz", phone_e164: "+50588887777" };
const CONFLICT = { status: 409, code: "appointments.slot_unavailable" };

const corte = { id: "s1", name: "Corte de dama", category: "Cabello", price_minor: 35_000 };
const tinte = {
  id: "s2",
  name: "Tinte completo",
  category: "Color",
  duration_minutes: 90,
  price_minor: 120_000,
};
const staff = [
  {
    id: "p1",
    display_name: "Rosa Martínez",
    branch_ids: [ids.branchA],
    service_ids: ["s1", "s2"],
  },
  { id: "p2", display_name: "Luis Pérez", branch_ids: [ids.branchA], service_ids: ["s1"] },
];

/** A free start on the given UTC instant; 15:00Z is 9:00 a. m. in Managua. */
const free = (startsAt: string, professionalId = "p1", resourceId: string | null = null) => ({
  professional_id: professionalId,
  resource_id: resourceId,
  starts_at: startsAt,
  ends_at: new Date(Date.parse(startsAt) + 45 * 60_000).toISOString(),
});
const nine = free("2026-11-18T15:00:00.000Z");
const ten = free("2026-11-18T16:00:00.000Z");
const two = free("2026-11-18T20:00:00.000Z");

const open = (weekday: number) => ({
  id: `w${weekday}`,
  weekday,
  starts_at_local: "09:00",
  ends_at_local: "17:00",
});
const monToSat = [1, 2, 3, 4, 5, 6].map(open);

const backend = (options: Parameters<typeof agendaBackend>[0] = {}) => {
  signedInBackend({
    me: meFixture({ role: "receptionist", permissions: RECEPTION_PERMISSIONS }),
    branches: [centro],
  });
  return agendaBackend({
    services: [corte, tinte],
    professionals: staff,
    availability: [nine, ten, two],
    customers: [ana],
    branchSchedule: monToSat,
    ...options,
  });
};

type User = Awaited<ReturnType<typeof renderApp>>["user"];

async function openDialog(user: User) {
  await user.click(await screen.findByRole("button", { name: "Nueva cita" }));
  return screen.findByRole("dialog", { name: "Nueva cita" });
}

const service = (dialog: HTMLElement, name: RegExp) =>
  within(dialog).findByRole("checkbox", { name });
const hour = (dialog: HTMLElement, name: RegExp) => within(dialog).findByRole("radio", { name });
const summary = (dialog: HTMLElement) =>
  within(dialog).getByRole("complementary", { name: "Resumen de la cita" });
const submit = (dialog: HTMLElement, name = "Agendar cita") =>
  within(dialog).getByRole("button", { name });

async function pickCustomer(dialog: HTMLElement, user: User) {
  await user.type(within(dialog).getByRole("searchbox"), "Ana");
  await user.click(await within(dialog).findByRole("button", { name: /Ana Ruiz/ }));
}

async function createCustomer(dialog: HTMLElement, user: User) {
  await user.click(within(dialog).getByRole("button", { name: "Crear cliente nuevo" }));
  await user.type(within(dialog).getByLabelText("Nombre completo"), "Eva Luna");
  await user.type(within(dialog).getByLabelText("Teléfono"), "88881234");
  await user.click(within(dialog).getByRole("button", { name: "Crear y usar en la cita" }));
}

async function fill(user: User) {
  const dialog = await openDialog(user);
  await pickCustomer(dialog, user);
  await user.click(await service(dialog, /Corte de dama/));
  await user.click(await hour(dialog, /^10:00/));
  return dialog;
}

/** Every read has answered and what it brought is on screen. */
async function refreshed(app: Awaited<ReturnType<typeof renderApp>>["app"]) {
  await waitFor(() => expect(app.queryClient.isFetching()).toBe(0));
  await act(() => new Promise<void>((resolve) => setTimeout(resolve)));
}

/** Takes over the minute timers; the returned function moves the clock and fires them. */
function controlClock() {
  const ticks: (() => void)[] = [];
  const real = window.setInterval.bind(window);
  vi.spyOn(globalThis, "setInterval").mockImplementation(((
    callback: () => void,
    delay?: number,
  ) => {
    if (delay === 60_000) ticks.push(callback);
    return real(callback, delay);
  }) as typeof setInterval);
  return (instant: string) => {
    vi.setSystemTime(instant);
    act(() => ticks.forEach((tick) => tick()));
  };
}

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Nueva cita: servicios, profesional y horas", () => {
  it("con el navegador en Madrid lista solo las horas de la respuesta, en hora de Managua", async () => {
    vi.stubEnv("TZ", "Europe/Madrid");
    backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    expect(
      within(dialog).getByText("Elija al menos un servicio para ver las horas libres."),
    ).toBeTruthy();

    await user.click(await service(dialog, /Corte de dama/));

    const times = (group: HTMLElement) =>
      within(group)
        .getAllByRole("radio")
        .map((item) => item.textContent);
    const morning = await within(dialog).findByRole("radiogroup", { name: "Mañana" });
    expect(times(morning)).toEqual(["9:00\u00a0a.\u00a0m.", "10:00\u00a0a.\u00a0m."]);
    expect(times(within(dialog).getByRole("radiogroup", { name: "Tarde" }))).toEqual([
      "2:00\u00a0p.\u00a0m.",
    ]);
  });

  it("numera los servicios en el orden en que se marcan y los envía así", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await pickCustomer(dialog, user);

    await user.click(await service(dialog, /Tinte completo/));
    await user.click(await service(dialog, /Corte de dama/));
    expect((await service(dialog, /Tinte completo/)).textContent).toMatch(/^1/);
    expect((await service(dialog, /Corte de dama/)).textContent).toMatch(/^2/);
    await user.click(await hour(dialog, /^10:00/));
    await user.click(submit(dialog));

    await waitFor(() => expect(state.writes).toHaveLength(1));
    expect(state.writes[0]?.body).toMatchObject({ service_ids: ["s2", "s1"] });
  });

  it("los marcados siguen a la vista al filtrar otra categoría", async () => {
    backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));
    const categories = within(dialog).getByRole("group", { name: "Categorías" });

    await user.click(within(categories).getByRole("button", { name: "Color" }));
    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(2);
    await user.click(await service(dialog, /Corte de dama/));

    expect(within(dialog).getAllByRole("checkbox")).toHaveLength(1);
  });

  it("con cinco servicios marcados no deja marcar un sexto", async () => {
    const services = Array.from({ length: 6 }, (_, index) => ({
      id: `x${index}`,
      name: `Servicio ${index}`,
    }));
    backend({ services });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    for (const { name } of services.slice(0, 5)) {
      await user.click(await service(dialog, new RegExp(name)));
    }

    expect(await service(dialog, /Servicio 5/)).toHaveProperty("disabled", true);
    expect(await service(dialog, /Servicio 4/)).toHaveProperty("disabled", false);
  });

  it("quien no hace un servicio elegido queda deshabilitado y lo dice", async () => {
    backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    const person = (name: RegExp) => within(dialog).getByRole("radio", { name });
    expect(person(/Luis Pérez/).textContent).toContain("Disponible");

    await user.click(await service(dialog, /Tinte completo/));

    expect(person(/Luis Pérez/).textContent).toContain("No hace tinte completo");
    expect(person(/Luis Pérez/)).toHaveProperty("disabled", true);
    await user.click(person(/Luis Pérez/));
    expect(person(/Cualquiera/).getAttribute("aria-checked")).toBe("true");
    expect(person(/Cualquiera/).textContent).toContain("1 puede hacerlo");
  });

  it("«Cualquiera» muestra quién y qué recurso asigna la respuesta y envía a esa persona", async () => {
    const state = backend({ availability: [free("2026-11-18T16:00:00.000Z", "p2", "r1")] });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);

    expect(within(summary(dialog)).getByText("Cualquiera → Luis Pérez")).toBeTruthy();
    expect(within(summary(dialog)).getByText("Sillón 1")).toBeTruthy();
    expect(within(summary(dialog)).getByText("Lo asigna el sistema")).toBeTruthy();
    await user.click(submit(dialog));

    await waitFor(() => expect(state.writes).toHaveLength(1));
    expect(state.availabilityQueries.at(0)?.get("professional_id")).toBe("any");
    expect(state.writes[0]?.body).toEqual({
      customer_id: "c1",
      service_ids: ["s1"],
      professional_id: "p2",
      starts_at: "2026-11-18T16:00:00.000Z",
    });
  });

  it("sin recurso en la hora no hay fila de recurso", async () => {
    backend();
    const { user } = await renderApp({ route });
    const dialog = await fill(user);

    expect(within(summary(dialog)).queryByText("Recurso")).toBeNull();
  });

  it("cambiar de profesional conserva la hora solo si sigue libre", async () => {
    backend({ availability: [ten, free("2026-11-18T16:00:00.000Z", "p2"), nine] });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));
    await user.click(within(dialog).getByRole("radio", { name: /Rosa Martínez/ }));
    await user.click(await hour(dialog, /^10:00/));

    await user.click(within(dialog).getByRole("radio", { name: /Luis Pérez/ }));
    expect((await hour(dialog, /^10:00/)).getAttribute("aria-checked")).toBe("true");

    await user.click(within(dialog).getByRole("radio", { name: /Rosa Martínez/ }));
    await user.click(await hour(dialog, /^9:00/));
    await user.click(within(dialog).getByRole("radio", { name: /Luis Pérez/ }));
    await waitFor(() => expect(within(dialog).getByText("Falta: cliente, hora.")).toBeTruthy());
  });

  it("una sola consulta para los 7 días, con libres, lleno y cerrado", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));
    await hour(dialog, /^9:00/);

    const days = within(within(dialog).getByRole("radiogroup", { name: "Día" })).getAllByRole(
      "radio",
    );
    expect(days.map((item) => item.textContent)).toEqual([
      "mié183 libres",
      "jue19Lleno",
      "vie20Lleno",
      "sáb21Lleno",
      "dom22Cerrado",
      "lun23Lleno",
      "mar24Lleno",
    ]);
    expect(days[4]).toHaveProperty("disabled", true);
    expect(state.availabilityQueries).toHaveLength(1);
    expect(state.availabilityQueries[0]?.get("from")).toBe("2026-11-18");
    expect(state.availabilityQueries[0]?.get("to")).toBe("2026-11-24");

    await user.click(days[1]!);
    expect(
      within(dialog).getByText(
        "No quedan horas libres ese día para 45 min. Pruebe otro día u otro profesional.",
      ),
    ).toBeTruthy();
    expect(state.availabilityQueries).toHaveLength(1);
  });

  it("con «Cualquiera», sumar un servicio conserva la hora aunque pase a otra persona", async () => {
    const state = backend({ availability: [free(ten.starts_at, "p2")] });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    expect(within(summary(dialog)).getByText("Cualquiera → Luis Pérez")).toBeTruthy();

    state.availability = [ten];
    await user.click(await service(dialog, /Tinte completo/));

    expect(await within(summary(dialog)).findByText("Cualquiera → Rosa Martínez")).toBeTruthy();
    expect((await hour(dialog, /^10:00/)).getAttribute("aria-checked")).toBe("true");
    await user.click(submit(dialog));
    await waitFor(() => expect(state.writes).toHaveLength(1));
    expect(state.writes[0]?.body).toMatchObject({
      service_ids: ["s1", "s2"],
      professional_id: "p1",
      starts_at: ten.starts_at,
    });
  });

  it.each([500, 403, 404])(
    "con un %s en el catálogo lo dice, no lo da por vacío, y deja reintentar",
    async (status) => {
      backend();
      let failing = true;
      server.use(
        http.get("*/appointments/services", () =>
          failing ? HttpResponse.json(problem(status, "fallo"), { status }) : undefined,
        ),
      );
      const { user } = await renderApp({ route });
      const dialog = await openDialog(user);

      expect((await within(dialog).findByRole("alert")).textContent).toBe(
        "No se pudieron cargar los servicios.",
      );
      expect(within(dialog).queryByText("No hay servicios activos.")).toBeNull();
      failing = false;
      await user.click(within(dialog).getByRole("button", { name: "Reintentar" }));

      expect(await service(dialog, /Corte de dama/)).toBeTruthy();
      expect(within(dialog).queryByRole("alert")).toBeNull();
    },
  );

  it("no muestra los servicios hasta conocer los precios de la sucursal", async () => {
    backend({ overrides: { s1: { price_minor: 40_000 } } });
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    server.use(http.get("*/service_overrides", () => held));
    const { app, user } = await renderApp({ route });
    const dialog = await openDialog(user);
    // Only the branch's own values are still on their way.
    await waitFor(() => expect(app.queryClient.isFetching()).toBe(1));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve)));
    expect(within(dialog).queryByRole("checkbox")).toBeNull();

    answer();

    expect((await service(dialog, /Corte de dama/)).textContent).toMatch(/C\$\s?400/);
  });

  it("sin los precios y duraciones de la sucursal no muestra ninguno y el total es solo el de la respuesta", async () => {
    backend({
      availabilityMeta: {
        duration_minutes: 60,
        price: { amount_minor: 45_000, currency: "NIO" },
      },
    });
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.get("*/service_overrides", () =>
        HttpResponse.json(problem(500, "internal.error"), { status: 500 }),
      ),
      http.get("*/availability", () => held),
    );
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);

    const card = await service(dialog, /Corte de dama/);
    expect(card.textContent).not.toMatch(/C\$|min/);
    expect(
      within(dialog).getByText(
        /^No se pudieron cargar los precios ni las duraciones de esta sucursal/,
      ),
    ).toBeTruthy();
    await user.click(card);
    expect(summary(dialog).textContent).toContain("Corte de dama");
    expect(summary(dialog).textContent).not.toMatch(/C\$|min/);

    answer();

    await waitFor(() => expect(summary(dialog).textContent).toMatch(/Total · 1 hC\$\s?450/));
    expect(summary(dialog).textContent).not.toContain("45 min");
  });

  it("el total sale de la respuesta y la tarjeta muestra el precio propio de la sucursal", async () => {
    backend({
      overrides: { s1: { price_minor: 40_000, duration_minutes: 60 } },
      // Not what the cards add up to: only the answer can bring it.
      availabilityMeta: {
        duration_minutes: 70,
        price: { amount_minor: 45_000, currency: "NIO" },
      },
    });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);

    const card = await service(dialog, /Corte de dama/);
    await waitFor(() => expect(card.textContent).toMatch(/1 h · C\$\s?400/));
    await user.click(card);

    await waitFor(() => expect(summary(dialog).textContent).toMatch(/Total · 1 h 10 minC\$\s?450/));
  });
});

describe("Nueva cita: fechas pasadas", () => {
  it("con el navegador en Tokio y la agenda en un día pasado parte de hoy en Managua", async () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    // 18:00 on the 17th in Managua is already the 18th in Tokyo.
    vi.setSystemTime("2026-11-18T00:00:00.000Z");
    const past = free("2026-11-17T23:30:00.000Z");
    const next = free("2026-11-18T00:15:00.000Z");
    const state = backend({ availability: [past, next] });
    const { user } = await renderApp({ route: "/agenda?date=2026-11-10" });
    const dialog = await openDialog(user);
    const days = within(within(dialog).getByRole("radiogroup", { name: "Día" })).getAllByRole(
      "radio",
    );
    expect(days[0]?.textContent).toBe("mar17Hoy");

    await user.click(await service(dialog, /Corte de dama/));
    await hour(dialog, /^6:15/);
    expect(within(dialog).queryByRole("radio", { name: /^5:30/ })).toBeNull();
    expect(state.availabilityQueries[0]?.get("from")).toBe("2026-11-17");

    await user.click(within(dialog).getByRole("button", { name: "Otra fecha" }));
    const calendar = await within(dialog).findByRole("dialog", { name: "Calendario" });
    const dayButton = async (text: string) => {
      const buttons = await within(calendar).findAllByRole("button");
      return buttons.find((item) => item.textContent === text);
    };
    await waitFor(async () => expect(await dayButton("16")).toHaveProperty("disabled", true));
    expect(await dayButton("17")).toHaveProperty("disabled", false);
  });

  it("con el modal abierto, la hora que acaba de pasar deja de ofrecerse", async () => {
    const moveTo = controlClock();
    backend({ availability: [free("2026-11-17T16:30:00.000Z"), free("2026-11-17T17:00:00.000Z")] });
    const { user } = await renderApp({ route: "/agenda?date=2026-11-17" });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));
    await hour(dialog, /^10:30/);

    moveTo("2026-11-17T16:31:00.000Z");

    expect(within(dialog).queryByRole("radio", { name: /^10:30/ })).toBeNull();
    expect(within(dialog).getByRole("radio", { name: /^11:00/ })).toBeTruthy();
  });

  it("la hora cuya preparación ya tendría que haber empezado deja de ofrecerse", async () => {
    const moveTo = controlClock();
    backend({
      availability: [free("2026-11-17T16:30:00.000Z"), free("2026-11-17T17:00:00.000Z")],
      availabilityMeta: { buffer_before_minutes: 15 },
    });
    const { user } = await renderApp({ route: "/agenda?date=2026-11-17" });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));
    await hour(dialog, /^10:30/);

    moveTo("2026-11-17T16:15:00.000Z");
    expect(within(dialog).getByRole("radio", { name: /^10:30/ })).toBeTruthy();
    moveTo("2026-11-17T16:16:00.000Z");

    expect(within(dialog).queryByRole("radio", { name: /^10:30/ })).toBeNull();
    expect(within(dialog).getByRole("radio", { name: /^11:00/ })).toBeTruthy();
  });
});

describe("Nueva cita: cliente", () => {
  it("el elegido muestra teléfono e historial, pedido una sola vez", async () => {
    const state = backend({
      customers: [ana, { id: "c2", full_name: "Ana Gómez", phone_e164: "+50588880000" }],
      stats: { total: 14, attended: 12, last_visit_at: "2026-11-12T16:00:00.000Z" },
    });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await pickCustomer(dialog, user);

    expect(
      await within(dialog).findByText("+505 8888 7777 · 14 citas · última visita 12 nov."),
    ).toBeTruthy();
    expect(state.customerStatsReads).toEqual(["c1"]);
    await user.click(within(dialog).getByRole("button", { name: "Cambiar" }));
    expect(within(dialog).getByRole("searchbox")).toBeTruthy();
  });

  it("busca por teléfono cuando se escriben dígitos", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);

    await user.type(within(dialog).getByRole("searchbox"), "8888-7777");

    await waitFor(() => expect(state.customerQueries.at(-1)?.get("phone")).toBe("8888-7777"));
  });

  it("crea un cliente sin cerrar el modal y lo deja elegido como nuevo", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);

    await createCustomer(dialog, user);

    expect(await within(dialog).findByText("Nuevo")).toBeTruthy();
    expect(within(summary(dialog)).getByText("Eva Luna")).toBeTruthy();
    expect(state.createdCustomers).toEqual([{ full_name: "Eva Luna", phone_e164: "88881234" }]);
    expect(state.customerStatsReads).toEqual([]);
  });

  it("si la creación restauró a un cliente archivado no lo llama nuevo ni pide su historial", async () => {
    const state = backend({ customerRestored: true, stats: { total: 14 } });
    const { app, user } = await renderApp({ route });
    const dialog = await openDialog(user);

    await createCustomer(dialog, user);

    expect(await within(dialog).findByRole("button", { name: "Cambiar" })).toBeTruthy();
    await refreshed(app);
    expect(within(summary(dialog)).getByText("Eva Luna")).toBeTruthy();
    expect(within(dialog).queryByText("Nuevo")).toBeNull();
    expect(within(dialog).queryByText(/Cliente nuevo|14 citas/)).toBeNull();
    expect(state.customerStatsReads).toEqual([]);
  });

  it("el creado aparece enseguida al volver a buscarlo", async () => {
    const state = backend({ customers: [] });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByRole("searchbox"), "Eva");
    await within(dialog).findByText("No encontramos clientes con esa búsqueda.");
    state.customers = [{ id: "c-nuevo", full_name: "Eva Luna", phone_e164: "+50588881234" }];

    await createCustomer(dialog, user);
    await user.click(await within(dialog).findByRole("button", { name: "Cambiar" }));
    await user.type(within(dialog).getByRole("searchbox"), "Eva");

    expect(await within(dialog).findByRole("button", { name: /Eva Luna/ })).toBeTruthy();
  });

  it("crear un cliente refresca los ya leídos sin retrasar la elección", async () => {
    backend();
    const { user } = await renderApp({ route: `${route}&customer=c1` });
    const dialog = await screen.findByRole("dialog", { name: "Nueva cita" });
    await user.click(await within(dialog).findByRole("button", { name: "Cambiar" }));
    let rereads = 0;
    server.use(
      http.get("*/customers/c1", async () => {
        rereads += 1;
        await delay("infinite");
      }),
    );

    await createCustomer(dialog, user);

    expect(await within(summary(dialog)).findByText("Eva Luna")).toBeTruthy();
    await waitFor(() => expect(rereads).toBe(1), { timeout: 1_000 });
  });

  it("un 422 al crear se muestra en su campo", async () => {
    backend({ customerInvalid: { field: "phone_e164", message: "El teléfono no es válido." } });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);

    await user.click(within(dialog).getByRole("button", { name: "Crear cliente nuevo" }));
    await user.type(within(dialog).getByLabelText("Nombre completo"), "Eva Luna");
    await user.type(within(dialog).getByLabelText("Teléfono"), "12");
    await user.click(within(dialog).getByRole("button", { name: "Crear y usar en la cita" }));

    expect(await within(dialog).findByText("El teléfono no es válido.")).toBeTruthy();
    const phone = within(dialog).getByLabelText("Teléfono");
    expect(phone.getAttribute("aria-invalid")).toBe("true");
    expect(phone.getAttribute("aria-describedby")).toBeTruthy();
    expect(
      within(dialog).getByLabelText("Nombre completo").getAttribute("aria-invalid"),
    ).toBeNull();
  });
});

describe("Nueva cita: agendar", () => {
  it("dice lo que falta, se acorta al completar y no envía nada incompleto", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    expect(within(dialog).getByText("Falta: cliente, servicio, hora.")).toBeTruthy();

    await user.click(await service(dialog, /Corte de dama/));
    expect(within(dialog).getByText("Falta: cliente, hora.")).toBeTruthy();
    expect(submit(dialog).getAttribute("aria-disabled")).toBe("true");
    await user.click(submit(dialog));
    await pickCustomer(dialog, user);
    await user.click(await hour(dialog, /^10:00/));

    expect(within(dialog).queryByText(/^Falta:/)).toBeNull();
    expect(submit(dialog).getAttribute("aria-disabled")).toBe("false");
    expect(state.writes).toEqual([]);
  });

  it("con éxito cierra, avisa y «Agendar otra» abre uno vacío", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    await user.click(within(dialog).getByRole("button", { name: "Agregar una nota" }));
    await user.type(within(dialog).getByLabelText(/Nota de la cita/), "Trae su tinte");
    const before = state.appointmentQueries.length;

    await user.click(submit(dialog));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
    expect(state.writes[0]).toMatchObject({ body: { notes: "Trae su tinte" } });
    expect(state.writes[0]?.key).toBeTruthy();
    await waitFor(() => expect(state.appointmentQueries.length).toBeGreaterThan(before));
    expect(
      await screen.findByText(
        /Cita agendada: Ana Ruiz, miércoles 18 de nov a las 10:00\sa\.\sm\. con Rosa Martínez/,
      ),
    ).toBeTruthy();
    const [again] = screen.getAllByRole("button", { name: "Agendar otra" });
    await user.click(again!);
    const fresh = await screen.findByRole("dialog", { name: "Nueva cita" });
    expect(within(fresh).getByText("Falta: cliente, servicio, hora.")).toBeTruthy();
  });

  it.each(["appointments.slot_unavailable", "appointments.person_unavailable"])(
    "un 409 %s quita la hora aunque el motor la ofrezca con otra persona y conserva el resto",
    async (code) => {
      const state = backend({ writeFailure: { status: 409, code } });
      const { user } = await renderApp({ route });
      const dialog = await fill(user);
      state.onWrite = () => {
        state.availability = [nine, free(ten.starts_at, "p2"), two];
      };

      await user.click(submit(dialog));

      expect((await within(dialog).findByRole("alert")).textContent).toMatch(
        /El horario de las 10:00\sa\.\sm\. ya no está disponible/,
      );
      await waitFor(() => expect(state.availabilityQueries.length).toBeGreaterThan(1));
      expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();
      expect(within(dialog).getByText("Falta: hora.")).toBeTruthy();
      expect(within(summary(dialog)).getByText("Ana Ruiz")).toBeTruthy();
      expect((await service(dialog, /Corte de dama/)).getAttribute("aria-checked")).toBe("true");
      const day = within(dialog).getByRole("radio", { name: /^Miércoles 18/ });
      expect(day.getAttribute("aria-checked")).toBe("true");

      state.failure = undefined;
      await user.click(await hour(dialog, /^9:00/));
      expect(within(dialog).queryByRole("alert")).toBeNull();
      await user.click(submit(dialog));
      await waitFor(() => expect(state.writes).toHaveLength(2));
      expect(state.writes[1]?.key).not.toBe(state.writes[0]?.key);
    },
  );

  it("un 422 de hora ya pasada la quita, lo dice y conserva el resto", async () => {
    const state = backend();
    server.use(
      http.post("*/appointments", () =>
        HttpResponse.json(validationProblem("starts_at", "in_the_past", "La hora ya pasó."), {
          status: 422,
        }),
      ),
    );
    const { user } = await renderApp({ route });
    const dialog = await fill(user);

    await user.click(submit(dialog));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Esa hora ya pasó. Elija otra.",
    );
    await waitFor(() => expect(state.availabilityQueries.length).toBeGreaterThan(1));
    expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();
    expect(within(dialog).getByText("Falta: hora.")).toBeTruthy();
    expect(within(summary(dialog)).getByText("Ana Ruiz")).toBeTruthy();
  });

  it("el aviso del 409 se trae a la vista, sin animación", async () => {
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    backend({ writeFailure: CONFLICT });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);

    await user.click(submit(dialog));

    const alert = await within(dialog).findByRole("alert");
    const calls = scroll.mock.calls.filter((_, index) => scroll.mock.contexts[index] === alert);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).not.toMatchObject({ behavior: "smooth" });
  });

  it("la hora perdida con unos servicios vuelve a ofrecerse con otros", async () => {
    backend({ writeFailure: CONFLICT });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    await user.click(submit(dialog));
    await within(dialog).findByRole("alert");
    expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();

    await user.click(await service(dialog, /Tinte completo/));

    expect(await hour(dialog, /^10:00/)).toBeTruthy();
  });

  it("con el 201 se cierra sin esperar a que la agenda se vuelva a leer", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    state.onWrite = () =>
      server.use(
        http.get("*/availability", () => delay("infinite")),
        http.get("*/stats", () => delay("infinite")),
      );

    await user.click(submit(dialog));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
  });

  it("al salir de la agenda se retira el aviso, cuyo «Agendar otra» ya no abriría nada", async () => {
    backend();
    const { app, user } = await renderApp({ route });
    await user.click(submit(await fill(user)));
    await screen.findByRole("button", { name: "Agendar otra" });

    await act(() => app.router.navigate("/customers"));

    // Well before the toast would expire by itself.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Agendar otra" })).toBeNull(), {
      timeout: 500,
    });
  });

  it("con un profesional concreto, el 409 conserva al profesional", async () => {
    backend({ writeFailure: CONFLICT });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await pickCustomer(dialog, user);
    await user.click(await service(dialog, /Corte de dama/));
    await user.click(within(dialog).getByRole("radio", { name: /Rosa Martínez/ }));
    await user.click(await hour(dialog, /^10:00/));

    await user.click(submit(dialog));

    await within(dialog).findByRole("alert");
    expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();
    const rosa = within(dialog).getByRole("radio", { name: /Rosa Martínez/ });
    expect(rosa.getAttribute("aria-checked")).toBe("true");
  });

  const fiveHundred = { status: 500, code: "internal.error" };
  const dropped = { status: 0, code: "" };
  it.each([
    ["un 500", "ya no se ofrece", fiveHundred, [nine, two]],
    ["un corte de red", "ya no se ofrece", dropped, [nine, two]],
    ["un 500", "pasa a otra persona", fiveHundred, [nine, free(ten.starts_at, "p2"), two]],
  ])(
    "tras %s, si el hueco %s, el resumen sigue en lo enviado y el reintento repite cuerpo y clave",
    async (_, __, failure, offeredLater) => {
      const state = backend({
        writeFailure: failure,
        availability: [nine, free(ten.starts_at, "p1", "r1"), two],
      });
      const { app, user } = await renderApp({ route });
      const dialog = await fill(user);
      await refreshed(app);
      const details = () => summary(dialog).firstElementChild?.textContent;
      const sent = details();
      for (const part of [
        /Miércoles 18 de nov, 10:00/,
        /10:00\sa\.\sm\. – 10:45/,
        /Cualquiera → Rosa Martínez/,
        /Sillón 1/,
        /Total · 45 minC\$\s?350/,
        /Así queda el día de Rosa Martínez/,
      ]) {
        expect(sent).toMatch(part);
      }
      // The booking was saved and only its answer was lost: the engine no longer offers that hour like before.
      state.onWrite = () => {
        state.availability = offeredLater;
        state.availabilityMeta = { price: { amount_minor: 99_900, currency: "NIO" } };
      };

      await user.click(submit(dialog));
      const retry = await within(dialog).findByRole("button", { name: "Reintentar" });
      await waitFor(() => expect(state.availabilityQueries.length).toBeGreaterThan(1));
      await refreshed(app);
      expect(details()).toBe(sent);
      expect((await hour(dialog, /^10:00/)).getAttribute("aria-checked")).toBe("true");
      state.failure = undefined;
      await user.click(retry);

      await waitFor(() => expect(state.writes).toHaveLength(2));
      expect(state.writes[1]).toEqual(state.writes[0]);
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
    },
  );
});

describe("Nueva cita: envío sin respuesta", () => {
  afterEach(() => onlineManager.setOnline(true));

  it("sin conexión no queda en espera: avisa, deja cerrar y no se envía sola al volver la red", async () => {
    const state = backend({ writeFailure: { status: 0, code: "" } });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    act(() => onlineManager.setOnline(false));

    await user.click(submit(dialog));

    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/pudo haberse guardado/);
    const attempts = state.writes.length;
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
    act(() => onlineManager.setOnline(true));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(state.writes).toHaveLength(attempts);
  });

  it("si la hora pasa mientras se envía, no dice que falta", async () => {
    backend();
    server.use(http.post("*/appointments", () => delay("infinite")));
    const moveClock = controlClock();
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    await user.click(submit(dialog));

    moveClock("2026-11-18T16:01:00.000Z");

    expect(summary(dialog).textContent).toMatch(/Miércoles 18 de nov, 10:00/);
    expect(within(dialog).queryByText(/^Falta:/)).toBeNull();
  });

  it("si el reintento de un envío incierto da 409, el formulario se libera y la cita siguiente lleva otra clave", async () => {
    const state = backend({ writeFailure: { status: 500, code: "internal.error" } });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    await user.click(submit(dialog));
    const retry = await within(dialog).findByRole("button", { name: "Reintentar" });
    expect(dialog.querySelector("[inert]")).not.toBeNull();
    state.failure = CONFLICT;
    await user.click(retry);

    expect(await within(dialog).findByText("Falta: hora.")).toBeTruthy();
    expect(dialog.querySelector("[inert]")).toBeNull();
    expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();

    state.failure = undefined;
    await user.click(await hour(dialog, /^9:00/));
    await user.click(submit(dialog));
    await waitFor(() => expect(state.writes).toHaveLength(3));
    expect(state.writes[1]!.key).toBe(state.writes[0]!.key);
    expect(state.writes[2]!.key).not.toBe(state.writes[0]!.key);
  });
});

describe("Nueva cita: teclado y cierre", () => {
  it.each(["escritorio", "celular"])(
    "con el resultado incierto, en %s no promete cerrar sin guardar, pide revisar la agenda y deja cerrar",
    async (size) => {
      if (size === "celular") {
        const media = window.matchMedia.bind(window);
        vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
          ...media(query),
          matches: query.includes("max-width"),
        }));
      }
      backend({ writeFailure: { status: 500, code: "internal.error" } });
      const { user } = await renderApp({ route });
      const dialog = await fill(user);

      await user.click(submit(dialog));

      expect((await within(dialog).findByRole("alert")).textContent).toMatch(
        /pudo haberse guardado: revise la agenda antes de agendarla otra vez/,
      );
      expect(within(dialog).queryByText("Esc o la X cierran sin guardar.")).toBeNull();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
    },
  );

  it("es modal, atrapa el foco, Esc cierra sin escribir y un clic fuera no cierra", async () => {
    const state = backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    for (let step = 0; step < 25; step += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    const overlay = document.querySelector<HTMLElement>("[data-slot=dialog-overlay]")!;
    await user.click(overlay);
    expect(screen.getByRole("dialog", { name: "Nueva cita" })).toBeTruthy();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nueva cita" })).toBeNull());
    expect(state.writes).toEqual([]);
  });

  it("las flechas mueven la elección y elegir en la Tarde suelta la de la Mañana", async () => {
    backend();
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));
    const nineRadio = await hour(dialog, /^9:00/);
    await user.click(nineRadio);

    // Held down: the choice follows the focus only while the arrow is pressed, and the focus moves a tick later.
    await user.keyboard("{ArrowRight>}");
    const tenRadio = await hour(dialog, /^10:00/);
    await waitFor(() => expect(tenRadio.getAttribute("aria-checked")).toBe("true"));
    await user.keyboard("{/ArrowRight}");
    await user.click(await hour(dialog, /^2:00/));

    const checked = within(dialog)
      .getAllByRole("radio", { checked: true })
      .map((item) => item.textContent);
    expect(checked.filter((text) => /\d:\d\d/.test(text ?? ""))).toEqual(["2:00\u00a0p.\u00a0m."]);
  });
});

describe("Nueva cita: así queda el día", () => {
  const friday = agendaAppointment({
    id: "viernes",
    starts_at: "2026-11-20T15:00:00.000Z",
    ends_at: "2026-11-20T15:45:00.000Z",
    customer_name: "Valeria Duarte",
  });

  it("muestra el día elegido, no el de la agenda", async () => {
    const state = backend({
      appointments: [friday],
      availability: [free("2026-11-20T16:00:00.000Z")],
      professionalSchedules: { p1: monToSat },
    });
    const { user } = await renderApp({ route });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));
    await user.click(within(dialog).getByRole("radio", { name: /^Viernes 20/ }));
    await user.click(await hour(dialog, /^10:00/));

    const panel = within(summary(dialog));
    expect(await panel.findByText("Así queda el día de Rosa Martínez")).toBeTruthy();
    expect(await panel.findByText("Valeria Duarte · Corte de dama")).toBeTruthy();
    expect(await panel.findByText(/Libre hasta las 5:00\sp\.\sm\./)).toBeTruthy();
    expect(
      state.appointmentQueries.some(
        (query) => query.get("from") === "2026-11-20" && query.get("professional_id") === "p1",
      ),
    ).toBe(true);
  });

  it("si los datos secundarios responden 403, la agenda y el modal siguen y nada dice libre", async () => {
    backend({ secondaryForbidden: true });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);

    expect(within(summary(dialog)).getByText("Ana Ruiz")).toBeTruthy();
    expect(within(dialog).queryByText(/Libre hasta/)).toBeNull();
    expect(submit(dialog).getAttribute("aria-disabled")).toBe("false");
  });
});

describe("Nueva cita desde la ficha del cliente", () => {
  const fromFile = `${route}&customer=c1`;

  it("abre con el cliente elegido y limpia la URL", async () => {
    backend();
    const { app } = await renderApp({ route: fromFile });

    const dialog = await screen.findByRole("dialog", { name: "Nueva cita" });
    expect(await within(summary(dialog)).findByText("Ana Ruiz")).toBeTruthy();
    expect(app.router.state.location.search).toBe("?date=2026-11-18");
  });

  it.each([403, 404])("con un %s al leer el cliente abre sin cliente", async (status) => {
    const state = backend({ customerReadStatus: status });
    await renderApp({ route: fromFile });

    const dialog = await screen.findByRole("dialog", { name: "Nueva cita" });
    expect(await within(dialog).findByRole("searchbox")).toBeTruthy();
    expect(state.customerReads).toEqual(["c1"]);
    expect(within(dialog).getByText("Falta: cliente, servicio, hora.")).toBeTruthy();
  });

  it("un cliente archivado no queda elegido", async () => {
    backend({ customers: [{ ...ana, archived_at: "2026-11-01T00:00:00.000Z" }] });
    await renderApp({ route: fromFile });

    const dialog = await screen.findByRole("dialog", { name: "Nueva cita" });
    expect(await within(dialog).findByRole("searchbox")).toBeTruthy();
    expect(within(summary(dialog)).queryByText("Ana Ruiz")).toBeNull();
  });

  it("sin permiso para agendar el enlace no abre nada", async () => {
    signedInBackend({
      me: meFixture({
        role: "receptionist",
        permissions: RECEPTION_PERMISSIONS.filter(
          (key) => key !== "appointments.appointment.create",
        ),
      }),
      branches: [centro],
    });
    const state = agendaBackend({ customers: [ana] });
    const { app } = await renderApp({ route: fromFile });

    await waitFor(() => expect(app.router.state.location.search).toBe("?date=2026-11-18"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(state.customerReads).toEqual([]);
  });
});

describe("Nueva cita: pendientes de M2.11", () => {
  it("un cliente restaurado sigue siendo restaurado al volver a elegirlo desde la búsqueda", async () => {
    const state = backend({ customerRestored: true, stats: { total: 14 } });
    const { app, user } = await renderApp({ route });
    const dialog = await openDialog(user);

    await createCustomer(dialog, user);
    await within(dialog).findByRole("button", { name: "Cambiar" });
    state.customers = [{ id: "c-nuevo", full_name: "Eva Luna", phone_e164: "88881234" }];

    await user.click(within(dialog).getByRole("button", { name: "Cambiar" }));
    await user.type(within(dialog).getByRole("searchbox"), "Eva");
    await user.click(await within(dialog).findByRole("button", { name: /Eva Luna/ }));
    await refreshed(app);

    expect(within(summary(dialog)).getByText("Eva Luna")).toBeTruthy();
    expect(within(dialog).queryByText("Nuevo")).toBeNull();
    expect(within(dialog).queryByText(/Cliente nuevo|14 citas/)).toBeNull();
    expect(state.customerStatsReads).toEqual([]);
  });

  it("al enviar ya no promete cerrar sin guardar y, pasado el límite, el resultado es incierto con la misma clave", async () => {
    const state = backend({ writeDelayMs: "infinite" });
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    expect(within(dialog).getByText("Esc o la X cierran sin guardar.")).toBeTruthy();

    // Only the request's timeout runs on the clock: the booking itself stays in flight until it fires.
    vi.useFakeTimers({ toFake: ["Date", "setTimeout"], now: NOW });
    fireEvent.click(submit(dialog));
    // Let the request reach the backend before the clock moves: only the timeout is on it.
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(state.writes).toHaveLength(1);
    expect(within(dialog).queryByText("Esc o la X cierran sin guardar.")).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(
      within(dialog).getByText(
        /pudo haberse guardado: revise la agenda antes de agendarla otra vez/,
      ),
    ).toBeTruthy();

    // The retry itself is not on the clock: only the timeout above needed it.
    vi.useRealTimers();
    fireEvent.click(within(dialog).getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(state.writes).toHaveLength(2));
    expect(state.writes[1]).toEqual(state.writes[0]);
  });

  it("la hora que la respuesta deja de ofrecer se suelta y no vuelve a quedar elegida si reaparece", async () => {
    const state = backend();
    const { app, user } = await renderApp({ route });
    const dialog = await fill(user);
    expect((await hour(dialog, /^10:00/)).getAttribute("aria-checked")).toBe("true");

    state.availability = [nine, two];
    await act(() => app.queryClient.invalidateQueries({ queryKey: ["agenda", "availability"] }));
    await waitFor(() => expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull());
    expect(within(dialog).getByText("Falta: hora.")).toBeTruthy();

    state.availability = [nine, ten, two];
    await act(() => app.queryClient.invalidateQueries({ queryKey: ["agenda", "availability"] }));
    expect(await hour(dialog, /^10:00/)).toBeTruthy();
    expect(
      within(dialog)
        .getByRole("radio", { name: /^10:00/ })
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(within(dialog).getByText("Falta: hora.")).toBeTruthy();
  });

  it("un profesional que no hace el servicio deja la tira en «Lleno», como el artboard", async () => {
    backend();
    const { user } = await renderApp({ route: `${route}&view=week&pro=p2` });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Tinte completo/));

    const days = within(within(dialog).getByRole("radiogroup", { name: "Día" })).getAllByRole(
      "radio",
    );
    expect(days.map((item) => item.textContent)).toEqual([
      "mié18Lleno",
      "jue19Lleno",
      "vie20Lleno",
      "sáb21Lleno",
      "dom22Cerrado",
      "lun23Lleno",
      "mar24Lleno",
    ]);
  });
});
