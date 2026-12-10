import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderApp } from "../../../../../test/render-app";
import {
  route,
  backend,
  openDialog,
  service,
  hour,
  submit,
  fill,
  withScenarioClock,
  summary,
} from "./new-appointment-test-kit";

withScenarioClock();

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

describe("Nueva cita: lectores de pantalla", () => {
  it("lo que falta para agendar se anuncia en una región viva", async () => {
    backend();
    const { user } = await renderApp({ route: "/agenda?date=2026-11-18" });
    const dialog = await openDialog(user);

    const missing = await within(summary(dialog)).findByText(/^Falta:/);
    expect(missing.closest("[role=status]")).not.toBeNull();
  });
});
