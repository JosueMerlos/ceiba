import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { servicesBackend } from "../../../test/catalog-backend";
import { branch, ids, meFixture, scheduleSlot } from "../../../test/fixtures";
import { renderApp } from "../../../test/render-app";
import { signedInBackend } from "../../../test/server";
import { STAFF_MANAGER_PERMISSIONS, staffBackend } from "../../../test/staff-backend";

const centro = branch(ids.branchA, ids.companyA, "Sucursal Centro");
const altamira = branch(ids.branchA2, ids.companyA, "Sucursal Altamira");
const WEEK = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

const avatarOf = (dialog: HTMLElement) =>
  dialog.querySelector<HTMLElement>('[data-slot="form-dialog-avatar"]')!;
const footerOf = (dialog: HTMLElement) =>
  dialog.querySelector<HTMLElement>('[data-slot="form-dialog-footer"]')!;
const stepStates = (dialog: HTMLElement) =>
  within(within(dialog).getByRole("list", { name: "Pasos" }))
    .getAllByRole("listitem")
    .map((item) => [item.textContent, item.getAttribute("data-state")]);

async function startCreating() {
  signedInBackend({
    me: meFixture({
      role: "company_manager",
      permissions: STAFF_MANAGER_PERMISSIONS,
      branch: null,
    }),
    branches: [centro, altamira],
  });
  servicesBackend();
  const backend = staffBackend({
    schedules: { "p-new-1": [scheduleSlot("a", 1, "09:00", "13:00")] },
  });
  const view = await renderApp({ route: "/professionals" });
  await view.user.click(await screen.findByRole("button", { name: "Nuevo profesional" }));
  const dialog = await screen.findByRole("dialog", { name: "Nuevo profesional" });
  return { ...view, backend, dialog };
}

describe("Modal de profesional al crear, fiel al diseño", () => {
  it("paso 1: avatar «+», «Nuevo profesional», su subtítulo, la nota del alta y «Crear y continuar» (AC16)", async () => {
    const { dialog } = await startCreating();

    const avatar = avatarOf(dialog);
    expect(avatar.textContent).toBe("");
    expect(avatar.querySelector("svg")).not.toBeNull();
    expect(within(dialog).getByText("Empiece por sus datos; lo demás puede esperar.")).toBeTruthy();
    expect(stepStates(dialog)).toEqual([
      ["1Perfil", "current"],
      ["2Servicios", "pending"],
      ["3Sucursal y horario", "pending"],
      ["4Ausencias", "pending"],
    ]);
    expect([...footerOf(dialog).children].map((child) => child.textContent)).toEqual([
      "Paso 1 de 4. Al continuar, el profesional queda creado.",
      "Crear y continuar",
    ]);
  });

  it("paso 3: iniciales, nombre, «Creado…», pasos 1 y 2 hechos, pie con omitir, atrás y guardar (AC16)", async () => {
    const { user, dialog: first } = await startCreating();
    await user.type(within(first).getByLabelText("Nombre para mostrar"), "Marlon Ruiz");
    await user.click(within(first).getByRole("button", { name: "Crear y continuar" }));
    const dialog = await screen.findByRole("dialog", { name: "Marlon Ruiz" });
    await user.click(within(dialog).getByRole("button", { name: "Omitir por ahora" }));

    expect(avatarOf(dialog).textContent).toBe("MR");
    expect(
      within(dialog).getByText("Creado. Complete lo que falta para poder agendarle."),
    ).toBeTruthy();
    expect(stepStates(dialog)).toEqual([
      ["Perfil", "done"],
      ["Servicios", "done"],
      ["3Sucursal y horario", "current"],
      ["4Ausencias", "pending"],
    ]);
    const bars = within(dialog)
      .getAllByRole("listitem")
      .map((item) => item.querySelector("[data-slot=step-bar]")!.className);
    expect(bars.map((bar) => bar.includes("bg-primary"))).toEqual([true, true, true, false]);
    expect([...footerOf(dialog).children].map((child) => child.textContent)).toEqual([
      "Paso 3 de 4. Puede completarlo después.",
      "Omitir por ahora",
      "Atrás",
      "Guardar y continuar",
    ]);

    await user.click(within(dialog).getByRole("button", { name: "Omitir por ahora" }));
    expect(within(footerOf(dialog)).getByRole("button", { name: "Terminar" })).toBeTruthy();
  });

  it("paso «Sucursal y horario»: chips con check, título con la sucursal, zona, copiar y la lista de siete días sin grilla (AC12)", async () => {
    const { user, backend, dialog: first } = await startCreating();
    await user.type(within(first).getByLabelText("Nombre para mostrar"), "Marlon Ruiz");
    await user.click(within(first).getByRole("button", { name: "Crear y continuar" }));
    const dialog = await screen.findByRole("dialog", { name: "Marlon Ruiz" });
    await user.click(within(dialog).getByRole("button", { name: "Omitir por ahora" }));

    const chips = within(dialog).getByRole("group", { name: "Sucursales donde atiende" });
    expect(
      within(chips)
        .getAllByRole("button")
        .map((chip) => [chip.textContent, chip.getAttribute("aria-pressed")]),
    ).toEqual([
      ["Sucursal Centro", "false"],
      ["Sucursal Altamira", "false"],
    ]);
    await user.click(within(chips).getByRole("button", { name: "Sucursal Centro" }));
    await waitFor(() => expect(backend.assignments).toHaveLength(1));

    expect(
      await within(dialog).findByRole("heading", { name: "Horario semanal en Sucursal Centro" }),
    ).toBeTruthy();
    expect(
      within(chips).getByRole("button", { name: "Sucursal Centro" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(within(dialog).getByText("Hora de Managua")).toBeTruthy();
    expect(
      within(dialog).getByRole("button", { name: "Usar horario de la sucursal" }),
    ).toBeTruthy();
    await within(dialog).findByRole("group", { name: "Lunes" });
    const days = within(dialog)
      .getAllByRole("group")
      .map((group) => group.getAttribute("aria-label"))
      .filter((name) => WEEK.includes(name ?? ""));
    expect(days).toEqual(WEEK);
    expect(
      within(within(dialog).getByRole("group", { name: "Lunes" })).getByRole("button", {
        name: "Quitar franja",
      }),
    ).toBeTruthy();
    expect(
      within(within(dialog).getByRole("group", { name: "Martes" })).getByText("No atiende"),
    ).toBeTruthy();
    expect(dialog.querySelector(".ec")).toBeNull();
    expect(dialog.querySelector("[data-slot=schedule-timeline]")).toBeNull();
    expect(within(dialog).queryByText(/Todo se guarda en la hora/)).toBeNull();
  });
});
