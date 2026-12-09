import { within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
});
