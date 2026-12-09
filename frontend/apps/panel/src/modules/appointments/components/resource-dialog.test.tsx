import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { branch, ids, meFixture, resource, scheduleSlot } from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { signedInBackend } from "../../../test/server";
import { STAFF_MANAGER_PERMISSIONS, staffBackend } from "../../../test/staff-backend";

const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const sillon = resource("r1", "Sillón 1", { kind: "chair" });

const asManager = () =>
  signedInBackend({
    me: meFixture({ role: "company_manager", permissions: STAFF_MANAGER_PERMISSIONS }),
    branches: [centro],
  });

/** The hours are the list editor: switches and time pills per day, never the hour grid. */
async function expectListEditor(dialog: HTMLElement) {
  const monday = await within(dialog).findByRole("group", { name: "Lunes" });
  expect(within(monday).getByRole("switch", { name: "Atiende el lunes" })).toBeTruthy();
  expect(
    within(dialog).getByRole("heading", { name: "Horario semanal en Sucursal Centro" }),
  ).toBeTruthy();
  expect(within(dialog).getByText("Hora de Managua")).toBeTruthy();
  // A list, never the hour grid.
  expect(dialog.querySelector("[data-slot=schedule-timeline]")).toBeNull();
  return monday;
}

describe("Modal de recurso: horario en lista (AC15)", () => {
  it("en el alta, el paso Horario es la lista y guarda con el mismo PUT", async () => {
    asManager();
    const backend = staffBackend({
      resources: [sillon],
      branchSchedules: { [ids.branchA]: [scheduleSlot("b2", 2, "09:00", "17:00")] },
    });
    const { user } = await renderApp({ route: "/resources" });

    await user.click(await screen.findByRole("button", { name: "Nuevo recurso" }));
    const first = await screen.findByRole("dialog", { name: "Nuevo recurso" });
    expect(first.querySelector('[data-slot="form-dialog-avatar"] svg')).not.toBeNull();
    await user.type(within(first).getByLabelText("Nombre"), "Camilla 1");
    await user.click(within(first).getByRole("combobox", { name: "Tipo" }));
    await user.click(await screen.findByRole("option", { name: "Equipo" }));
    await user.click(within(first).getByRole("button", { name: "Continuar" }));
    const dialog = await screen.findByRole("dialog", { name: "Camilla 1" });
    expect(dialog.querySelector('[data-slot="form-dialog-avatar"]')!.textContent).toBe("C1");

    await expectListEditor(dialog);
    const tuesday = within(dialog).getByRole("group", { name: "Martes" });
    await user.click(within(tuesday).getByRole("switch", { name: "Atiende el martes" }));
    await user.click(within(dialog).getByRole("button", { name: "Terminar" }));

    await waitFor(() => expect(backend.schedulePuts).toHaveLength(1));
    expect(backend.schedulePuts[0]!.body).toEqual({
      slots: [{ weekday: 2, starts_at_local: "09:00", ends_at_local: "17:00" }],
    });
  });

  it("al editar, la pestaña Horario es la misma lista", async () => {
    asManager();
    staffBackend({
      resources: [sillon],
      schedules: { r1: [scheduleSlot("a", 1, "09:00", "13:00")] },
      branchSchedules: { [ids.branchA]: [scheduleSlot("b1", 1, "09:00", "13:00")] },
    });
    const { user } = await renderApp({ route: "/resources" });

    await user.click(await screen.findByRole("button", { name: "Ver Sillón 1" }));
    const panel = await screen.findByRole("complementary", { name: "Sillón 1" });
    await user.click(within(panel).getByRole("button", { name: "Editar recurso" }));
    const dialog = await screen.findByRole("dialog", { name: "Sillón 1" });
    const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
    await user.click(within(tabs).getByRole("tab", { name: "Horario" }));

    const monday = await expectListEditor(dialog);
    expect(within(monday).getAllByRole("combobox")).toHaveLength(2);
  });
});

const footerOf = (dialog: HTMLElement) =>
  dialog.querySelector<HTMLElement>('[data-slot="form-dialog-footer"]')!;

describe("Modal de recurso al editar: pie como el del profesional", () => {
  it("al abrir Horario lee el de la sucursal y un día cerrado dice «No disponible»", async () => {
    asManager();
    const backend = staffBackend({
      resources: [sillon],
      schedules: { r1: [scheduleSlot("a", 1, "09:00", "13:00")] },
      branchSchedules: { [ids.branchA]: [scheduleSlot("b1", 1, "09:00", "13:00")] },
    });
    const { user } = await renderApp({ route: "/resources" });

    await user.click(await screen.findByRole("button", { name: "Ver Sillón 1" }));
    const panel = await screen.findByRole("complementary", { name: "Sillón 1" });
    await user.click(within(panel).getByRole("button", { name: "Editar recurso" }));
    const dialog = await screen.findByRole("dialog", { name: "Sillón 1" });
    const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
    await user.click(within(tabs).getByRole("tab", { name: "Horario" }));

    const sunday = await within(dialog).findByRole("group", { name: "Domingo" });
    expect(within(sunday).getByText("No disponible")).toBeTruthy();
    expect(within(sunday).queryByText("No atiende")).toBeNull();
    expect(backend.branchScheduleReads).toEqual([ids.branchA]);
  });

  it("cada pestaña avisa qué se guarda y su acción es «Guardar cambios» (Ausencias agrega)", async () => {
    asManager();
    staffBackend({
      resources: [sillon],
      schedules: { r1: [scheduleSlot("a", 1, "09:00", "13:00")] },
      branchSchedules: { [ids.branchA]: [scheduleSlot("b1", 1, "09:00", "13:00")] },
    });
    const { user } = await renderApp({ route: "/resources" });

    await user.click(await screen.findByRole("button", { name: "Ver Sillón 1" }));
    const panel = await screen.findByRole("complementary", { name: "Sillón 1" });
    await user.click(within(panel).getByRole("button", { name: "Editar recurso" }));
    const dialog = await screen.findByRole("dialog", { name: "Sillón 1" });
    const tabs = within(dialog).getByRole("tablist", { name: "Secciones" });
    const footerTexts = () => [...footerOf(dialog).children].map((child) => child.textContent);

    expect(footerTexts()).toEqual(["Se guarda solo la pestaña Datos.", "Guardar cambios"]);

    await user.click(within(tabs).getByRole("tab", { name: "Horario" }));
    await expectListEditor(dialog);
    expect(footerTexts()).toEqual(["Se guarda solo la pestaña Horario.", "Guardar cambios"]);

    await user.click(within(tabs).getByRole("tab", { name: "Ausencias" }));
    await within(dialog).findByRole("group", { name: "Desde" });
    expect(within(footerOf(dialog)).getByText("Se guarda solo la pestaña Ausencias.")).toBeTruthy();
    expect(within(footerOf(dialog)).getByRole("button", { name: "Agregar ausencia" })).toBeTruthy();
  });
});
