import { screen, waitFor, within } from "@testing-library/react";
import { delay, http } from "msw";
import { describe, expect, it } from "vitest";
import { RECEPTION_PERMISSIONS, agendaBackend } from "../../../../../test/agenda-backend";
import { meFixture } from "../../../../../test/fixtures";
import { renderApp } from "../../../../../test/render-app";
import { server, signedInBackend } from "../../../../../test/server";
import {
  centro,
  route,
  ana,
  backend,
  openDialog,
  summary,
  pickCustomer,
  createCustomer,
  refreshed,
  withScenarioClock,
} from "./new-appointment-test-kit";

withScenarioClock();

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

describe("Nueva cita: cliente mientras se crea", () => {
  it("no se cierra con Esc mientras se crea el cliente", async () => {
    backend();
    server.use(http.post("*/branches/:branchId/customers", () => delay("infinite")));
    const { user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await openDialog(user);
    await createCustomer(dialog, user);

    await user.keyboard("{Escape}");

    expect(screen.getByRole("dialog", { name: "Nueva cita" })).toBeTruthy();
  });

  it("al cambiar la vista del cliente el foco va a la vista nueva", async () => {
    backend();
    const { user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await openDialog(user);

    await pickCustomer(dialog, user);
    const change = await within(dialog).findByRole("button", { name: "Cambiar" });
    await waitFor(() => expect(document.activeElement).toBe(change));

    await user.click(change);
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("searchbox")));
  });
});
