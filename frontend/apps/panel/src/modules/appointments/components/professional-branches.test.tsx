import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { branch, ids } from "../../../test/fixtures";
import { renderWithI18n } from "../../../test/render-with-i18n";
import { ProfessionalBranches } from "./professional-branches";

const branches = [
  branch(ids.branchA, ids.companyA, "Sucursal Centro"),
  branch(ids.branchA2, ids.companyA, "Sucursal Norte"),
];

describe("ProfessionalBranches", () => {
  it("cada sucursal es un chip que dice si está asignada, con check en las asignadas (AC12)", async () => {
    await renderWithI18n(
      <ProfessionalBranches
        branches={branches}
        assignedIds={[ids.branchA]}
        canAssign
        onAssign={vi.fn()}
        onUnassign={vi.fn()}
      />,
    );
    const group = screen.getByRole("group", { name: "Sucursales donde atiende" });
    const centro = within(group).getByRole("button", { name: "Sucursal Centro" });
    const norte = within(group).getByRole("button", { name: "Sucursal Norte" });
    expect(centro.getAttribute("aria-pressed")).toBe("true");
    expect(norte.getAttribute("aria-pressed")).toBe("false");
    expect(centro.querySelector("svg")).not.toBeNull();
    expect(norte.querySelector("svg")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("pulsar un chip sin asignar pide asignarla; pulsar uno asignado pide quitarla", async () => {
    const onAssign = vi.fn();
    const onUnassign = vi.fn();
    const { user } = await renderWithI18n(
      <ProfessionalBranches
        branches={branches}
        assignedIds={[ids.branchA]}
        canAssign
        onAssign={onAssign}
        onUnassign={onUnassign}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Sucursal Norte" }));
    expect(onAssign).toHaveBeenCalledWith(ids.branchA2);
    await user.click(screen.getByRole("button", { name: "Sucursal Centro" }));
    expect(onUnassign).toHaveBeenCalledWith(ids.branchA);
  });

  it("sin permiso de asignar los chips están deshabilitados (gate)", async () => {
    const onAssign = vi.fn();
    const { user } = await renderWithI18n(
      <ProfessionalBranches
        branches={branches}
        assignedIds={[]}
        canAssign={false}
        onAssign={onAssign}
        onUnassign={vi.fn()}
      />,
    );
    const box = screen.getByRole("button", { name: "Sucursal Centro" });
    expect(box).toHaveProperty("disabled", true);
    await user.click(box);
    expect(onAssign).not.toHaveBeenCalled();
  });

  it("sin sucursales visibles dice que no hay a dónde asignar", async () => {
    await renderWithI18n(
      <ProfessionalBranches
        branches={[]}
        assignedIds={[]}
        canAssign
        onAssign={vi.fn()}
        onUnassign={vi.fn()}
      />,
    );
    expect(screen.getByText("No hay sucursales disponibles para asignar.")).toBeTruthy();
  });
});
