import { act, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../../../../../test/render-app";
import {
  backend,
  fill,
  hour,
  nine,
  route,
  ten,
  two,
  withScenarioClock,
} from "./new-appointment-test-kit";

withScenarioClock();

describe("Nueva cita: hora que deja de ofrecerse", () => {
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
});
