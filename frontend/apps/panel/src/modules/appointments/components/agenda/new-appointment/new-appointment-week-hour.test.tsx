import { act, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { pickDate } from "../../../../../test/date-time-fields";
import { renderApp } from "../../../../../test/render-app";
import {
  backend,
  fill,
  hour,
  nine,
  route,
  two,
  withScenarioClock,
  type User,
} from "./new-appointment-test-kit";

withScenarioClock();

const otherDate = (dialog: HTMLElement, user: User, day: string) =>
  pickDate(user, within(dialog).getByRole("button", { name: "Otra fecha" }), day);

describe("Nueva cita: la hora entre semanas", () => {
  it("ir a la semana siguiente y volver conserva la hora elegida si sigue libre", async () => {
    backend();
    const { user } = await renderApp({ route });
    const dialog = await fill(user);
    expect((await hour(dialog, /^10:00/)).getAttribute("aria-checked")).toBe("true");

    await otherDate(dialog, user, "2026-11-26");
    await waitFor(() => expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull());
    await otherDate(dialog, user, "2026-11-18");

    await waitFor(async () =>
      expect((await hour(dialog, /^10:00/)).getAttribute("aria-checked")).toBe("true"),
    );
    expect(within(dialog).queryByText(/^Falta:/)).toBeNull();
  });

  it("una respuesta que cubre ese día y ya no ofrece la hora la borra, aunque se vuelva a la semana", async () => {
    const state = backend();
    const { app, user } = await renderApp({ route });
    const dialog = await fill(user);

    await otherDate(dialog, user, "2026-11-26");
    state.availability = [nine, two];
    await act(() => app.queryClient.invalidateQueries({ queryKey: ["agenda", "availability"] }));
    await otherDate(dialog, user, "2026-11-18");
    await hour(dialog, /^9:00/);
    expect(within(dialog).queryByRole("radio", { name: /^10:00/ })).toBeNull();

    state.availability = [
      nine,
      { ...nine, starts_at: "2026-11-18T16:00:00.000Z", ends_at: "2026-11-18T16:45:00.000Z" },
      two,
    ];
    await act(() => app.queryClient.invalidateQueries({ queryKey: ["agenda", "availability"] }));
    expect((await hour(dialog, /^10:00/)).getAttribute("aria-checked")).toBe("false");
  });
});
