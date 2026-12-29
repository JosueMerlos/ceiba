import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FormDialog, FormScreen } from "../src";

const screenLabels = {
  unsavedLabel: "Sin guardar",
  cancelLabel: "Cancelar",
  stepCounter: (step: number, total: number) => `Paso ${step} de ${total}`,
  leaveTitle: "¿Salir sin guardar?",
  leaveDescription: "Perderá los cambios.",
  leaveLabel: "Salir",
  keepEditingLabel: "Seguir editando",
};

const props = {
  open: true,
  onOpenChange: () => {},
  title: "Editar servicio",
  closeLabel: "Cerrar",
  footer: <button type="submit">Guardar cambios</button>,
  children: <p>Campos</p>,
};

const avatar = () => document.querySelector("[data-slot=form-dialog-avatar]")!;

describe("FormDialog: avatar", () => {
  it("es redondo salvo que se pida cuadrado", () => {
    const round = render(<FormDialog {...props} leading="DE" />);
    expect(avatar().className).toContain("rounded-full");
    round.unmount();

    render(<FormDialog {...props} leading="CC" leadingShape="square" />);
    expect(avatar().className).toContain("rounded-xl");
    expect(avatar().className).not.toContain("rounded-full");
  });
});

describe("FormScreen: aspecto de ficha", () => {
  it("por defecto marca los cambios sin guardar y ofrece «Cancelar»", () => {
    render(<FormScreen {...props} dirty screenLabels={screenLabels} />);

    expect(screen.getByText("Sin guardar")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
  });

  it("con `recordChrome` deja el botón de guardar solo y sin insignia", () => {
    render(<FormScreen {...props} dirty recordChrome screenLabels={screenLabels} />);

    expect(screen.queryByText("Sin guardar")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeTruthy();
  });
});
