import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ActionDialog, ActionSheet, Button } from "../src";

const frames = [
  ["ActionDialog", ActionDialog],
  ["ActionSheet", ActionSheet],
] as const;

describe.each(frames)("%s", (_name, Frame) => {
  it("ocupado: Cancelar queda deshabilitado y Escape no cierra", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Frame
        open
        onOpenChange={onOpenChange}
        busy
        title="¿Archivar Sillón 1?"
        description="Deja de usarse."
        cancelLabel="Cancelar"
        actions={<Button type="button">Archivar</Button>}
      />,
    );

    const cancel = screen.getByRole("button", { name: "Cancelar" });
    expect((cancel as HTMLButtonElement).disabled).toBe(true);
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "¿Archivar Sillón 1?" })).toBeTruthy();
  });

  it("sin ocupar: Escape cierra", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Frame
        open
        onOpenChange={onOpenChange}
        title="¿Archivar Sillón 1?"
        description="Deja de usarse."
        cancelLabel="Cancelar"
        actions={<Button type="button">Archivar</Button>}
      />,
    );

    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
