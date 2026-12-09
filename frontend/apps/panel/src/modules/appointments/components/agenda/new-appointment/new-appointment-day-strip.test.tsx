import { within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../../../../../test/render-app";
import { backend, openDialog, route, service, withScenarioClock } from "./new-appointment-test-kit";

withScenarioClock();

describe("Nueva cita: tira de días", () => {
  it("un profesional que no hace el servicio deja la tira en «Lleno», como el artboard", async () => {
    backend();
    const { user } = await renderApp({ route: `${route}&view=week&pro=p2` });
    const dialog = await openDialog(user);
    await user.click(await service(dialog, /Tinte completo/));

    const days = within(within(dialog).getByRole("radiogroup", { name: "Día" })).getAllByRole(
      "radio",
    );
    const expected = [
      ["mié", "18", "Lleno"],
      ["jue", "19", "Lleno"],
      ["vie", "20", "Lleno"],
      ["sáb", "21", "Lleno"],
      ["dom", "22", "Cerrado"],
      ["lun", "23", "Lleno"],
      ["mar", "24", "Lleno"],
    ];
    expect(days).toHaveLength(expected.length);
    days.forEach((tile, index) => {
      for (const text of expected[index]!) expect(within(tile).getByText(text)).toBeTruthy();
    });
  });
});
