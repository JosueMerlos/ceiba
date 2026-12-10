import { within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ids } from "../../../../../test/fixtures";
import { renderApp } from "../../../../../test/render-app";
import {
  backend,
  createCustomer,
  openDialog,
  refreshed,
  route,
  summary,
  withScenarioClock,
} from "./new-appointment-test-kit";

withScenarioClock();

describe("Nueva cita: cliente restaurado", () => {
  it("al volver a elegir un cliente restaurado se ven las cifras que da el servidor, que cuentan desde la restauración", async () => {
    const state = backend({ customerRestored: true, stats: { total: 2 } });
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
    expect(state.customerStatsReads).toEqual(["c-nuevo"]);
    expect(await within(dialog).findByText(/2 citas/)).toBeTruthy();
  });

  it("restaurar deja vieja cualquier cifra o historial del cliente que ya estuviera en memoria", async () => {
    backend({ customerRestored: true });
    const { app, user } = await renderApp({ route });
    const stats = ["customers", ids.companyA, "stats", ids.branchA, "c-nuevo"];
    const history = ["customers", ids.companyA, "history", ids.branchA, "c-nuevo", "past"];
    app.queryClient.setQueryData(stats, { data: { total: 14 } });
    app.queryClient.setQueryData(history, { pages: [], pageParams: [] });
    const dialog = await openDialog(user);

    await createCustomer(dialog, user);
    await within(dialog).findByRole("button", { name: "Cambiar" });

    expect(app.queryClient.getQueryState(stats)?.isInvalidated).toBe(true);
    expect(app.queryClient.getQueryState(history)?.isInvalidated).toBe(true);
  });
});
