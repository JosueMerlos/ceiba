import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { createPortal } from "react-dom";
import { describe, expect, it, vi } from "vitest";
import { ContextPanel } from "../src";

function Harness({ initiallyOpen = false, footer }: { initiallyOpen?: boolean; footer?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Editar servicio
      </button>
      <ContextPanel
        id="panel-servicio"
        open={open}
        onOpenChange={setOpen}
        title="Corte de cabello"
        closeLabel="Cerrar edición"
        footer={footer ? <button type="button">Guardar cambios</button> : undefined}
      >
        <label>
          Nombre
          <input defaultValue="Corte" />
        </label>
      </ContextPanel>
      <button type="button">Después del panel</button>
    </div>
  );
}

describe("ContextPanel", () => {
  it("abierto es un <aside> (complementary) con el título como nombre y el id dado", () => {
    render(<Harness initiallyOpen footer />);

    const panel = screen.getByRole("complementary", { name: "Corte de cabello" });
    expect(panel.id).toBe("panel-servicio");
    expect(within(panel).getByRole("heading", { name: "Corte de cabello" })).toBeTruthy();
    expect(within(panel).getByLabelText("Nombre")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Guardar cambios" })).toBeTruthy();
  });

  it("cerrado no deja nada en el árbol (la hoja recupera el ancho)", () => {
    render(<Harness />);

    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("el botón de cierre lleva aria-expanded y aria-controls apuntando al id", () => {
    render(<Harness initiallyOpen />);

    const close = screen.getByRole("button", { name: "Cerrar edición" });
    expect(close.getAttribute("aria-expanded")).toBe("true");
    expect(close.getAttribute("aria-controls")).toBe("panel-servicio");
  });

  it("cerrar avisa con false y devuelve el foco al disparador", async () => {
    render(<Harness />);
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: "Editar servicio" });

    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Cerrar edición" }));

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("Escape dentro del panel lo cierra y devuelve el foco", async () => {
    render(<Harness />);
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: "Editar servicio" });

    await user.click(trigger);
    await user.click(screen.getByLabelText("Nombre"));
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("no es modal: el foco por teclado sale del panel (no lo atrapa)", async () => {
    render(<Harness initiallyOpen footer />);
    const user = userEvent.setup();

    for (let step = 0; step < 5; step += 1) await user.tab();

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Después del panel" }));
    expect(screen.getByRole("complementary").getAttribute("aria-modal")).toBeNull();
  });

  it("si quien lo usa lo desmonta al cerrar, el foco también vuelve al disparador", async () => {
    function Unmounting() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Editar servicio
          </button>
          {open ? (
            <ContextPanel
              id="panel-servicio"
              open
              onOpenChange={(next) => (next ? undefined : setOpen(false))}
              title="Corte de cabello"
              closeLabel="Cerrar edición"
            >
              x
            </ContextPanel>
          ) : null}
        </div>
      );
    }
    render(<Unmounting />);
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name: "Editar servicio" });

    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Cerrar edición" }));

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("el subtítulo va bajo el título, describe el panel y no entra en su nombre", () => {
    render(
      <ContextPanel
        id="detalle"
        open
        onOpenChange={() => {}}
        title="Corte de dama"
        subtitle="Cortes"
        closeLabel="Cerrar"
      >
        x
      </ContextPanel>,
    );

    const panel = screen.getByRole("complementary", { name: "Corte de dama" });
    const subtitle = within(panel).getByText("Cortes");
    expect(subtitle.getAttribute("data-slot")).toBe("context-panel-subtitle");
    expect(subtitle.previousElementSibling).toBe(
      within(panel).getByRole("heading", { name: "Corte de dama" }),
    );
    expect(panel.getAttribute("aria-describedby")).toBe(subtitle.id);
  });

  it("sin subtítulo el panel no se describe con nada", () => {
    render(<Harness initiallyOpen />);

    const panel = screen.getByRole("complementary", { name: "Corte de cabello" });
    expect(panel.getAttribute("aria-describedby")).toBeNull();
    expect(panel.querySelector("[data-slot=context-panel-subtitle]")).toBeNull();
  });

  it("el título del panel se enlaza por un id con sufijo -title", () => {
    render(<Harness initiallyOpen />);

    const heading = screen.getByRole("heading", { name: "Corte de cabello" });
    expect(heading.id).toBe("panel-servicio-title");
  });

  it("si el disparador ya no existe al cerrar, no falla (adversarial)", async () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <ContextPanel id="p" open onOpenChange={onOpenChange} title="T" closeLabel="Cerrar">
        x
      </ContextPanel>,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Cerrar" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    rerender(
      <ContextPanel id="p" open={false} onOpenChange={onOpenChange} title="T" closeLabel="Cerrar">
        x
      </ContextPanel>,
    );
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  describe("variantes", () => {
    const classes = (element: HTMLElement) => element.className.split(" ");

    it("por defecto flota sobre la hoja: posición absoluta, sin ancho propio en el flujo", () => {
      render(<Harness initiallyOpen />);

      const panel = screen.getByRole("complementary", { name: "Corte de cabello" });
      expect(panel.getAttribute("data-variant")).toBe("floating");
      expect(classes(panel)).toEqual(expect.arrayContaining(["absolute", "right-4", "shadow-lg"]));
      // A docked column would take width from the sheet in every breakpoint.
      expect(panel.className).not.toMatch(/(^|\s)(lg:)?(sticky|shrink-0|w-80)(\s|$)/);
      expect(panel.className).not.toMatch(/lg:(sticky|static|w-80|shadow-none)/);
    });

    it("flotante es una tarjeta compacta: arriba a la derecha, alto según su contenido y con tope", () => {
      render(<Harness initiallyOpen footer />);

      const panel = screen.getByRole("complementary", { name: "Corte de cabello" });
      // Stretching top to bottom is the full-height drawer the prototype does not have.
      expect(panel.className).not.toMatch(/(^|\s)(inset-y-\S+|bottom-\S+|h-full)(\s|$)/);
      expect(classes(panel)).toEqual(
        expect.arrayContaining([
          "top-(--context-panel-top)",
          "w-[min(20rem,calc(100%-2rem))]",
          "max-h-[calc(100%-var(--context-panel-top)-1rem)]",
        ]),
      );
      expect(panel.style.getPropertyValue("--context-panel-top")).toBe("16px");
    });

    it("solo el cuerpo se desplaza: el título y el pie quedan fijos dentro de la tarjeta", () => {
      render(<Harness initiallyOpen footer />);

      const panel = screen.getByRole("complementary", { name: "Corte de cabello" });
      const body = within(panel).getByLabelText("Nombre").closest("[data-slot=context-panel-body]");
      const footer = within(panel)
        .getByRole("button", { name: "Guardar cambios" })
        .closest("[data-slot=context-panel-footer]");
      expect(body?.className).toContain("overflow-y-auto");
      expect(body?.className).toContain("min-h-0");
      expect(footer).not.toBeNull();
      expect(body?.contains(footer!)).toBe(false);
    });

    it("anchorTop baja la tarjeta (p. ej. bajo el encabezado de la agenda) y su tope de alto con ella", () => {
      render(
        <ContextPanel
          id="d"
          open
          onOpenChange={() => {}}
          title="Detalle"
          closeLabel="Cerrar"
          anchorTop={122}
        >
          x
        </ContextPanel>,
      );

      const panel = screen.getByRole("complementary", { name: "Detalle" });
      expect(panel.style.getPropertyValue("--context-panel-top")).toBe("122px");
    });

    it("lo que va sobre el título (una insignia) no entra en el nombre del panel ni del título", () => {
      render(
        <ContextPanel
          id="d"
          open
          onOpenChange={() => {}}
          title="Ana Ruiz"
          eyebrow={<span>Confirmada</span>}
          closeLabel="Cerrar"
        >
          x
        </ContextPanel>,
      );

      const panel = screen.getByRole("complementary", { name: "Ana Ruiz" });
      const heading = within(panel).getByRole("heading", { name: "Ana Ruiz" });
      const badge = within(panel).getByText("Confirmada");
      expect(
        badge.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("Escape en algo abierto desde el panel (un menú en un portal) no cierra el panel", async () => {
      const onOpenChange = vi.fn();
      render(
        <ContextPanel id="d" open onOpenChange={onOpenChange} title="Detalle" closeLabel="Cerrar">
          {createPortal(<button type="button">Cancelar cita</button>, document.body)}
        </ContextPanel>,
      );
      const user = userEvent.setup();

      screen.getByRole("button", { name: "Cancelar cita" }).focus();
      await user.keyboard("{Escape}");

      expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("acoplado no recibe el tope de alto ni el ancla de la tarjeta (regresión de Marca)", () => {
      render(
        <ContextPanel
          id="marca"
          variant="docked"
          open
          onOpenChange={() => {}}
          title="Marca"
          closeLabel="Cerrar"
          anchorTop={122}
        >
          x
        </ContextPanel>,
      );

      const panel = screen.getByRole("complementary", { name: "Marca" });
      expect(panel.className).not.toContain("max-h-");
      expect(panel.className).not.toContain("--context-panel-top");
      expect(panel.style.getPropertyValue("--context-panel-top")).toBe("");
      expect(classes(panel)).toEqual(expect.arrayContaining(["inset-y-2", "right-2"]));
    });

    it("acoplado ocupa su columna desde lg, a todo el alto y sin self-start", () => {
      render(
        <ContextPanel
          id="marca"
          variant="docked"
          open
          onOpenChange={() => {}}
          title="Marca"
          closeLabel="Cerrar"
        >
          x
        </ContextPanel>,
      );

      const panel = screen.getByRole("complementary", { name: "Marca" });
      expect(panel.getAttribute("data-variant")).toBe("docked");
      expect(classes(panel)).toEqual(
        expect.arrayContaining(["lg:static", "lg:h-full", "lg:w-80", "lg:shrink-0"]),
      );
      expect(panel.className).not.toContain("self-start");
      expect(panel.className).not.toContain("lg:sticky");
    });
  });
});
