import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderApp } from "../../../../../test/render-app";
import { NOW, backend, fill, route, submit, withScenarioClock } from "./new-appointment-test-kit";

withScenarioClock();

describe("Nueva cita: envío sin respuesta", () => {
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
});
