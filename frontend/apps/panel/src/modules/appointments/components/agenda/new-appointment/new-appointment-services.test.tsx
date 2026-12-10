import { act, waitFor, within } from "@testing-library/react";
import { http, HttpResponse, delay } from "msw";
import { describe, expect, it, vi } from "vitest";
import { problem, service as catalogService } from "../../../../../test/fixtures";
import { renderApp } from "../../../../../test/render-app";
import { server } from "../../../../../test/server";
import {
  route,
  free,
  nine,
  ten,
  backend,
  openDialog,
  service,
  hour,
  summary,
  submit,
  pickCustomer,
  fill,
  controlClock,
  withScenarioClock,
} from "./new-appointment-test-kit";
import { onlineManager } from "@tanstack/react-query";

withScenarioClock();

const page = (data: unknown[]) => ({ data, page: { has_more: false, next_cursor: null } });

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

describe("Nueva cita: precios y servicios que cambian", () => {
  it("el total lleva la moneda de la respuesta, no la del catálogo", async () => {
    backend({ availabilityMeta: { price: { amount_minor: 45_000, currency: "USD" } } });
    const { user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));

    await waitFor(() => expect(summary(dialog).textContent).toMatch(/US\$\s?450/));
  });

  it("un servicio archivado mientras se agenda sigue a la vista, marcado, para poder desmarcarlo", async () => {
    const state = backend();
    const { app, user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Corte de dama/));
    server.use(
      http.get("*/appointments/services", () =>
        HttpResponse.json(page([catalogService("s2", "Tinte completo")])),
      ),
    );
    await app.queryClient.invalidateQueries({ queryKey: ["catalog"] });
    await within(dialog).findByRole("checkbox", { name: /Tinte completo/ });

    const archived = await service(dialog, /Corte de dama/);
    expect(archived.getAttribute("aria-checked")).toBe("true");
    await user.click(archived);
    await waitFor(() =>
      expect(within(dialog).queryByRole("checkbox", { name: /Corte de dama/ })).toBeNull(),
    );
    expect(state.writes).toHaveLength(0);
  });

  it("si los precios de la sucursal no se leyeron, el aviso deja reintentar y al lograrlo los muestra", async () => {
    backend({ overrides: { s1: { price_minor: 40_000 } } });
    server.use(
      http.get(
        "*/service_overrides",
        () => HttpResponse.json(problem(500, "internal.error"), { status: 500 }),
        { once: true },
      ),
    );
    const { user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await openDialog(user);
    const notice = await within(dialog).findByText(/precios ni las duraciones/);

    await user.click(within(notice.parentElement!).getByRole("button", { name: "Reintentar" }));

    await waitFor(() => expect(within(dialog).queryByText(/precios ni las duraciones/)).toBeNull());
    expect((await service(dialog, /Corte de dama/)).textContent).toMatch(/C\$\s?400/);
  });

  it("al volver la red con los precios caídos, la lista de servicios no se vacía mientras se releen", async () => {
    backend();
    server.use(
      http.get("*/service_overrides", () =>
        HttpResponse.json(problem(500, "internal.error"), { status: 500 }),
      ),
    );
    const { user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await openDialog(user);
    await service(dialog, /Corte de dama/);
    server.use(http.get("*/service_overrides", () => delay("infinite")));

    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));

    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(within(dialog).getByRole("checkbox", { name: /Corte de dama/ })).toBeTruthy();
  });
});
