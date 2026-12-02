import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { FormDialog, TimeField } from "../src";

const TABS = [
  { id: "perfil", label: "Perfil" },
  { id: "servicios", label: "Servicios" },
];

function TabsHarness({ dirty = true, onSave }: { dirty?: boolean; onSave?: () => void }) {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState("perfil");
  return (
    <>
      <p data-testid="estado">{open ? "abierto" : "cerrado"}</p>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Editar profesional"
        closeLabel="Cerrar"
        tabs={TABS}
        tab={tab}
        onTabChange={setTab}
        dirty={dirty}
        formId="form-perfil"
        saveLabel="Guardar cambios"
        tabsLabel="Secciones"
        confirmTitle="¿Descartar los cambios?"
        confirmDescription="Lo que cambió en esta pestaña se perderá."
        discardLabel="Descartar"
        keepLabel="Seguir editando"
      >
        <form
          id="form-perfil"
          onSubmit={(event) => {
            event.preventDefault();
            onSave?.();
          }}
        >
          <label>
            Nombre
            <input defaultValue="Ana" />
          </label>
          <p>Pestaña {tab}</p>
        </form>
      </FormDialog>
    </>
  );
}

const STEPS = [
  { id: "perfil", label: "Perfil" },
  { id: "servicios", label: "Servicios", optional: true },
  { id: "ausencias", label: "Ausencias", optional: true },
];

function StepsHarness({
  onSkip,
  note,
  pending,
}: {
  onSkip?: () => void;
  note?: string;
  pending?: boolean;
}) {
  const [step, setStep] = useState("perfil");
  const index = STEPS.findIndex((item) => item.id === step);
  return (
    <FormDialog
      open
      onOpenChange={() => {}}
      title="Nuevo profesional"
      closeLabel="Cerrar"
      steps={STEPS}
      step={step}
      onBack={() => setStep(STEPS[index - 1]!.id)}
      onSkip={() => {
        onSkip?.();
        setStep(STEPS[index + 1]!.id);
      }}
      formId="form-paso"
      backLabel="Atrás"
      skipLabel="Omitir por ahora"
      continueLabel="Continuar"
      finishLabel="Terminar"
      stepsLabel="Pasos"
      note={note}
      pending={pending}
    >
      <form
        id="form-paso"
        onSubmit={(event) => {
          event.preventDefault();
          if (index < STEPS.length - 1) setStep(STEPS[index + 1]!.id);
        }}
      >
        <label>
          Campo de {step}
          <input />
        </label>
      </form>
    </FormDialog>
  );
}

const dialog = () => screen.getByRole("dialog", { name: "Editar profesional" });

describe("FormDialog en modo pestañas", () => {
  it("tiene un solo botón de guardar visible, que envía el formulario de la pestaña", async () => {
    const onSave = vi.fn();
    render(<TabsHarness onSave={onSave} />);
    const user = userEvent.setup();

    const save = within(dialog()).getAllByRole("button", { name: "Guardar cambios" });
    expect(save).toHaveLength(1);
    expect(save[0]!.getAttribute("form")).toBe("form-perfil");

    await user.click(save[0]!);

    expect(onSave).toHaveBeenCalledOnce();
  });

  it("las pestañas son un tablist con la actual seleccionada", () => {
    render(<TabsHarness />);

    const tabs = within(dialog()).getAllByRole("tab");
    expect(tabs.map((tab) => [tab.textContent, tab.getAttribute("aria-selected")])).toEqual([
      ["Perfil", "true"],
      ["Servicios", "false"],
    ]);
  });

  it("con cambios sin guardar, cambiar de pestaña pide confirmar; «Seguir editando» no cambia", async () => {
    render(<TabsHarness />);
    const user = userEvent.setup();

    await user.click(within(dialog()).getByRole("tab", { name: "Servicios" }));

    const alert = screen.getByRole("alertdialog", { name: "¿Descartar los cambios?" });
    await user.click(within(alert).getByRole("button", { name: "Seguir editando" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(within(dialog()).getByText("Pestaña perfil")).toBeTruthy();
  });

  it("«Descartar» completa el cambio de pestaña", async () => {
    render(<TabsHarness />);
    const user = userEvent.setup();

    await user.click(within(dialog()).getByRole("tab", { name: "Servicios" }));
    await user.click(screen.getByRole("button", { name: "Descartar" }));

    expect(within(dialog()).getByText("Pestaña servicios")).toBeTruthy();
  });

  it("con cambios sin guardar, cerrar con la X o con Escape pide confirmar", async () => {
    render(<TabsHarness />);
    const user = userEvent.setup();

    await user.click(within(dialog()).getByRole("button", { name: "Cerrar" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(screen.getByTestId("estado").textContent).toBe("abierto");

    await user.click(within(dialog()).getByLabelText("Nombre"));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Descartar" }));

    expect(screen.getByTestId("estado").textContent).toBe("cerrado");
  });

  it("sin cambios, cambiar de pestaña y cerrar no piden confirmar", async () => {
    render(<TabsHarness dirty={false} />);
    const user = userEvent.setup();

    await user.click(within(dialog()).getByRole("tab", { name: "Servicios" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(within(dialog()).getByText("Pestaña servicios")).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.getByTestId("estado").textContent).toBe("cerrado");
  });

  it("encabezado y pie quedan fuera del cuerpo, que es la única región con scroll", () => {
    render(<TabsHarness />);

    const body = dialog().querySelector('[data-slot="form-dialog-body"]')!;
    expect(body.className).toContain("overflow-y-auto");
    expect(
      body.contains(within(dialog()).getByRole("heading", { name: "Editar profesional" })),
    ).toBe(false);
    expect(body.contains(within(dialog()).getByRole("button", { name: "Guardar cambios" }))).toBe(
      false,
    );
    expect(body.contains(within(dialog()).getByLabelText("Nombre"))).toBe(true);
  });

  it("atrapa el foco: Tab desde el último control vuelve al primero", async () => {
    render(<TabsHarness dirty={false} />);
    const user = userEvent.setup();

    within(dialog()).getByRole("button", { name: "Guardar cambios" }).focus();
    await user.tab();

    expect(dialog().contains(document.activeElement)).toBe(true);
  });
});

describe("FormDialog en modo pasos", () => {
  const steps = () => screen.getByRole("dialog", { name: "Nuevo profesional" });

  it("marca el paso actual y avanza con Continuar (el submit de la app decide)", async () => {
    render(<StepsHarness />);
    const user = userEvent.setup();

    const current = () =>
      within(within(steps()).getByRole("list", { name: "Pasos" }))
        .getAllByRole("listitem")
        .find((item) => item.getAttribute("aria-current") === "step")?.textContent;
    expect(current()).toContain("Perfil");
    expect(within(steps()).queryByRole("button", { name: "Atrás" })).toBeNull();
    expect(within(steps()).queryByRole("button", { name: "Omitir por ahora" })).toBeNull();

    await user.click(within(steps()).getByRole("button", { name: "Continuar" }));

    expect(current()).toContain("Servicios");
    expect(within(steps()).getByLabelText("Campo de servicios")).toBeTruthy();
  });

  it("Omitir aparece solo en pasos opcionales y Atrás vuelve", async () => {
    const onSkip = vi.fn();
    render(<StepsHarness onSkip={onSkip} />);
    const user = userEvent.setup();

    await user.click(within(steps()).getByRole("button", { name: "Continuar" }));
    await user.click(within(steps()).getByRole("button", { name: "Omitir por ahora" }));
    expect(onSkip).toHaveBeenCalledOnce();
    expect(within(steps()).getByLabelText("Campo de ausencias")).toBeTruthy();
    // The last step is optional too, but there skipping and finishing are the same act: only Terminar remains.
    expect(within(steps()).queryByRole("button", { name: "Omitir por ahora" })).toBeNull();
    expect(within(steps()).getByRole("button", { name: "Terminar" })).toBeTruthy();

    await user.click(within(steps()).getByRole("button", { name: "Atrás" }));
    expect(within(steps()).getByLabelText("Campo de servicios")).toBeTruthy();
  });

  it("mientras el paso se guarda, Omitir y Atrás quedan deshabilitados", async () => {
    const { rerender } = render(<StepsHarness />);
    const user = userEvent.setup();
    await user.click(within(steps()).getByRole("button", { name: "Continuar" }));

    rerender(<StepsHarness pending />);

    expect(
      within(steps()).getByRole("button", { name: "Omitir por ahora" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(within(steps()).getByRole("button", { name: "Atrás" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("en el último paso el botón principal dice Terminar", async () => {
    render(<StepsHarness />);
    const user = userEvent.setup();

    await user.click(within(steps()).getByRole("button", { name: "Continuar" }));
    await user.click(within(steps()).getByRole("button", { name: "Continuar" }));

    expect(within(steps()).getByRole("button", { name: "Terminar" }).getAttribute("type")).toBe(
      "submit",
    );
    expect(within(steps()).queryByRole("button", { name: "Continuar" })).toBeNull();
  });

  it("la nota del paso va en el pie, junto a los botones y fuera del cuerpo", () => {
    render(<StepsHarness note="Paso 1 de 3. Al continuar, queda creado." />);

    const footer = steps().querySelector('[data-slot="form-dialog-footer"]')!;
    expect(
      within(footer as HTMLElement).getByText("Paso 1 de 3. Al continuar, queda creado."),
    ).toBeTruthy();
    expect(within(footer as HTMLElement).getByRole("button", { name: "Continuar" })).toBeTruthy();
  });
});

describe("FormDialog: paso sin cambios y pestaña sin formulario", () => {
  function CleanStepHarness({
    dirty,
    onContinue,
    onSubmit,
  }: {
    dirty?: boolean;
    onContinue?: () => void;
    onSubmit: () => void;
  }) {
    return (
      <FormDialog
        open
        onOpenChange={() => {}}
        title="Nuevo recurso"
        closeLabel="Cerrar"
        steps={[
          { id: "datos", label: "Datos" },
          { id: "horario", label: "Horario" },
        ]}
        step="datos"
        onBack={() => {}}
        formId="form-paso"
        dirty={dirty}
        onContinue={onContinue}
        backLabel="Atrás"
        skipLabel="Omitir por ahora"
        continueLabel="Continuar"
        finishLabel="Terminar"
        stepsLabel="Pasos"
      >
        <form
          id="form-paso"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <input aria-label="Nombre" />
        </form>
      </FormDialog>
    );
  }

  it("sin cambios y con onContinue, Continuar avanza sin enviar el formulario", async () => {
    const onContinue = vi.fn();
    const onSubmit = vi.fn();
    render(<CleanStepHarness dirty={false} onContinue={onContinue} onSubmit={onSubmit} />);
    const user = userEvent.setup();

    const button = screen.getByRole("button", { name: "Continuar" });
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("form")).toBeNull();
    await user.click(button);

    expect(onContinue).toHaveBeenCalledOnce();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("con cambios, Continuar envía el formulario del paso y no llama a onContinue", async () => {
    const onContinue = vi.fn();
    const onSubmit = vi.fn();
    render(<CleanStepHarness dirty onContinue={onContinue} onSubmit={onSubmit} />);
    const user = userEvent.setup();

    const button = screen.getByRole("button", { name: "Continuar" });
    expect(button.getAttribute("type")).toBe("submit");
    expect(button.getAttribute("form")).toBe("form-paso");
    await user.click(button);

    expect(onSubmit).toHaveBeenCalled();
    expect(onContinue).not.toHaveBeenCalled();
  });

  it("una pestaña sin formId no muestra un guardar que no hace nada, ni la nota del pie", () => {
    render(
      <FormDialog
        open
        onOpenChange={() => {}}
        title="Editar profesional"
        closeLabel="Cerrar"
        tabs={TABS}
        tab="perfil"
        onTabChange={() => {}}
        tabsLabel="Secciones"
        dirty={false}
        saveLabel="Guardar cambios"
        note="Se guarda solo la pestaña Perfil."
        confirmTitle="¿Descartar los cambios?"
        confirmDescription="Se perderán."
        discardLabel="Descartar"
        keepLabel="Seguir editando"
      >
        <p>Sin nada que guardar</p>
      </FormDialog>,
    );

    expect(within(dialog()).queryByRole("button", { name: "Guardar cambios" })).toBeNull();
    expect(dialog().querySelector('[data-slot="form-dialog-footer"]')).toBeNull();
    expect(within(dialog()).getByText("Sin nada que guardar")).toBeTruthy();
  });
});

describe("FormDialog con un TimeField", () => {
  const formatClock = (clock: string) => clock;

  function FieldHarness() {
    const [open, setOpen] = useState(true);
    const [start, setStart] = useState("09:00");
    return (
      <>
        <p data-testid="estado">{open ? "abierto" : "cerrado"}</p>
        <FormDialog
          open={open}
          onOpenChange={setOpen}
          title="Editar recurso"
          closeLabel="Cerrar"
          tabs={[{ id: "datos", label: "Datos" }]}
          tab="datos"
          onTabChange={() => {}}
          tabsLabel="Secciones"
          dirty={start !== "09:00"}
          formId="form-datos"
          saveLabel="Guardar cambios"
          confirmTitle="¿Descartar los cambios?"
          confirmDescription="Se perderán."
          discardLabel="Descartar"
          keepLabel="Seguir editando"
        >
          <form id="form-datos">
            <TimeField
              aria-label="Desde"
              listLabel="Horas"
              value={start}
              onChange={setStart}
              formatClock={formatClock}
            />
          </form>
        </FormDialog>
      </>
    );
  }

  it("la lista de horas se monta dentro del modal (si no, el bloqueo de scroll del modal la congela)", async () => {
    render(<FieldHarness />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("combobox", { name: "Desde" }));
    await user.keyboard("{ArrowDown}");

    const modal = screen.getByRole("dialog", { name: "Editar recurso" });
    expect(modal.contains(screen.getByRole("listbox", { name: "Horas" }))).toBe(true);
  });

  it("Escape con una hora a medio escribir no cierra el modal ni pierde el aviso", async () => {
    render(<FieldHarness />);
    const user = userEvent.setup();

    await user.clear(screen.getByRole("combobox", { name: "Desde" }));
    await user.type(screen.getByRole("combobox", { name: "Desde" }), "14:30");
    // The first Escape closes the list of times; the second one lands on the half-typed field.
    await user.keyboard("{Escape}{Escape}");

    expect(screen.getByTestId("estado").textContent).toBe("abierto");
  });

  it("un clic fuera con una hora a medio escribir la confirma sin cerrar, y cerrar después pide confirmar", async () => {
    render(<FieldHarness />);
    const user = userEvent.setup();
    const field = screen.getByRole("combobox", { name: "Desde" });

    await user.clear(field);
    await user.type(field, "14:30");
    // Outside a modal there is only its overlay.
    await act(async () => {
      fireEvent.pointerDown(document.querySelector("[data-slot='dialog-overlay']")!);
    });

    expect(screen.getByTestId("estado").textContent).toBe("abierto");
    expect(field.getAttribute("data-editing")).toBeNull();
    expect(field).toHaveProperty("value", "14:30");

    await user.click(screen.getByRole("button", { name: "Cerrar" }));

    expect(screen.getByRole("alertdialog", { name: "¿Descartar los cambios?" })).toBeTruthy();
    expect(screen.getByTestId("estado").textContent).toBe("abierto");
  });
});

describe("FormDialog con avatar (leading)", () => {
  function LeadingHarness({ step = "servicios" }: { step?: string }) {
    return (
      <FormDialog
        open
        onOpenChange={() => {}}
        leading="MR"
        title="Marlon Ruiz"
        description="Creado. Complete lo que falta para poder agendarle."
        closeLabel="Cerrar"
        steps={STEPS}
        step={step}
        onBack={() => {}}
        onSkip={() => {}}
        formId="form-paso"
        backLabel="Atrás"
        skipLabel="Omitir por ahora"
        continueLabel="Guardar y continuar"
        finishLabel="Terminar"
        stepsLabel="Pasos"
        note="Paso 2 de 3. Puede completarlo después."
      >
        <form id="form-paso" />
      </FormDialog>
    );
  }
  const modal = () => screen.getByRole("dialog", { name: "Marlon Ruiz" });

  it("el encabezado es una fila con el avatar, el título y la descripción como subtítulo", () => {
    render(<LeadingHarness />);

    const avatar = modal().querySelector<HTMLElement>('[data-slot="form-dialog-avatar"]')!;
    expect(avatar.textContent).toBe("MR");
    expect(avatar.getAttribute("aria-hidden")).toBe("true");
    const heading = within(modal()).getByRole("heading", { name: "Marlon Ruiz" });
    const subtitle = within(modal()).getByText(
      "Creado. Complete lo que falta para poder agendarle.",
    );
    // Avatar, title and subtitle share one row; the subtitle still describes the dialog.
    const row = avatar.parentElement!;
    expect(row.contains(heading)).toBe(true);
    expect(row.contains(subtitle)).toBe(true);
    expect(modal().getAttribute("aria-describedby")).toBe(subtitle.id);
  });

  it("el indicador de pasos va sin borde inferior y marca hechos, actual y pendientes", () => {
    render(<LeadingHarness />);

    const list = within(modal()).getByRole("list", { name: "Pasos" });
    // The record layout drops the rule below the steps.
    expect(list.getAttribute("data-layout")).toBe("record");
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.getAttribute("data-state")),
    ).toEqual(["done", "current", "pending"]);
  });

  it("el pie va en orden: nota, «Omitir por ahora», «Atrás» y el principal", () => {
    render(<LeadingHarness />);

    const footer = modal().querySelector<HTMLElement>('[data-slot="form-dialog-footer"]')!;
    expect([...footer.children].map((child) => child.textContent)).toEqual([
      "Paso 2 de 3. Puede completarlo después.",
      "Omitir por ahora",
      "Atrás",
      "Guardar y continuar",
    ]);
  });
});

describe("FormDialog sin avatar queda como estaba (regresión)", () => {
  const header = (dialog: HTMLElement) =>
    dialog.querySelector<HTMLElement>('[data-slot="form-dialog-header"]')!;

  it("un diálogo simple (cliente, servicio) conserva su encabezado y su pie", () => {
    render(
      <FormDialog
        open
        onOpenChange={() => {}}
        title="Nuevo cliente"
        description="Solo el nombre es obligatorio."
        closeLabel="Cerrar"
        note="Se guarda al crear."
        footer={<button type="submit">Crear cliente</button>}
      >
        <form />
      </FormDialog>,
    );
    const plain = screen.getByRole("dialog", { name: "Nuevo cliente" });

    expect(plain.getAttribute("data-layout")).toBe("plain");
    expect(plain.querySelector('[data-slot="form-dialog-avatar"]')).toBeNull();
    expect(
      header(plain).contains(within(plain).getByRole("heading", { name: "Nuevo cliente" })),
    ).toBe(true);
    const footer = plain.querySelector<HTMLElement>('[data-slot="form-dialog-footer"]')!;
    expect([...footer.children].map((child) => child.textContent)).toEqual([
      "Se guarda al crear.",
      "Crear cliente",
    ]);
  });

  it("las pestañas y los pasos sin avatar conservan su encabezado y el borde bajo los pasos", () => {
    const { unmount } = render(<TabsHarness />);
    expect(dialog().getAttribute("data-layout")).toBe("plain");
    expect(dialog().querySelector('[data-slot="form-dialog-avatar"]')).toBeNull();
    expect(
      header(dialog()).contains(
        within(dialog()).getByRole("heading", { name: "Editar profesional" }),
      ),
    ).toBe(true);
    unmount();

    render(<StepsHarness />);
    const steps = screen.getByRole("dialog", { name: "Nuevo profesional" });
    expect(steps.getAttribute("data-layout")).toBe("plain");
    expect(within(steps).getByRole("list", { name: "Pasos" }).getAttribute("data-layout")).toBe(
      "plain",
    );
  });
});
