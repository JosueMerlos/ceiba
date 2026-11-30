import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../src";

describe("Tabs", () => {
  function Visits() {
    return (
      <Tabs defaultValue="upcoming">
        <TabsList aria-label="Citas">
          <TabsTrigger value="upcoming">Próximas</TabsTrigger>
          <TabsTrigger value="past">Pasadas</TabsTrigger>
          <TabsTrigger value="all">Todas</TabsTrigger>
        </TabsList>
        <TabsContent value="upcoming">Lista de próximas</TabsContent>
        <TabsContent value="past">Lista de pasadas</TabsContent>
        <TabsContent value="all">Lista completa</TabsContent>
      </Tabs>
    );
  }

  it("expone la lista, las pestañas y el panel activo con sus roles", () => {
    render(<Visits />);

    expect(screen.getByRole("tablist", { name: "Citas" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Próximas" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(screen.getByRole("tabpanel").textContent).toBe("Lista de próximas");
  });

  it("se recorre con las flechas, Home y End", async () => {
    render(<Visits />);
    screen.getByRole("tab", { name: "Próximas" }).focus();

    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tabpanel").textContent).toBe("Lista de pasadas");
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Todas" }));
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Próximas" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tabpanel").textContent).toBe("Lista completa");
  });
});

describe("Popover con ancla virtual", () => {
  function Anchored({ onOpenChange }: { onOpenChange(open: boolean): void }) {
    const [open, setOpen] = useState(true);
    const rect = new DOMRect(40, 80, 120, 32);
    return (
      <Popover
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next);
          setOpen(next);
        }}
      >
        <PopoverAnchor virtualRef={{ current: { getBoundingClientRect: () => rect } }} />
        <PopoverContent aria-label="Editar franja">
          <button type="button">Listo</button>
        </PopoverContent>
      </Popover>
    );
  }

  it("abre anclado a un elemento que React no pinta, con nombre accesible, y Escape lo cierra", async () => {
    const onOpenChange = vi.fn();
    render(<Anchored onOpenChange={onOpenChange} />);

    const popover = await screen.findByRole("dialog", { name: "Editar franja" });
    expect(popover.getAttribute("data-slot")).toBe("popover-content");

    await userEvent.keyboard("{Escape}");

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
