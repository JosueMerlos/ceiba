import { act, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { onlineManager } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { problem } from "../../../../../test/fixtures";
import { service as catalogService } from "../../../../../test/fixtures";
import { renderApp } from "../../../../../test/render-app";
import { server } from "../../../../../test/server";
import {
  backend,
  createCustomer,
  fill,
  openDialog,
  pickCustomer,
  service,
  submit,
  summary,
  withScenarioClock,
} from "./new-appointment-test-kit";

withScenarioClock();

const page = (data: unknown[]) => ({ data, page: { has_more: false, next_cursor: null } });

describe("Nueva cita: pendientes de la primera versión", () => {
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

  it("si el reintento de un envío incierto choca con un 429 antes de procesarse, conserva la clave", async () => {
    const state = backend({ writeFailure: { status: 500, code: "internal.error" } });
    const { user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await fill(user);
    await user.click(submit(dialog));
    state.failure = { status: 429, code: "rate_limit.exceeded" };
    await user.click(await within(dialog).findByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(state.writes).toHaveLength(2));

    state.failure = undefined;
    await user.click(await within(dialog).findByRole("button", { name: "Reintentar" }));

    await waitFor(() => expect(state.writes).toHaveLength(3));
    expect(new Set(state.writes.map((write) => write.key)).size).toBe(1);
  });

  it("si se sale de la agenda mientras se envía, el aviso de agendada no ofrece «Agendar otra»", async () => {
    backend({ writeDelayMs: 300 });
    const { app, user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    await user.click(submit(await fill(user)));

    await act(() => app.router.navigate("/customers"));

    expect(await screen.findByText(/Cita agendada/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Agendar otra" })).toBeNull();
  });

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

  it("lo que falta para agendar se anuncia en una región viva", async () => {
    backend();
    const { user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await openDialog(user);

    const missing = await within(summary(dialog)).findByText(/^Falta:/);
    expect(missing.closest("[role=status]")).not.toBeNull();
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
