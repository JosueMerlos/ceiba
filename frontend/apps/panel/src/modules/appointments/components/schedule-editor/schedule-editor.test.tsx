import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { scheduleSlot } from "../../../../test/fixtures";
import { renderWithI18n } from "../../../../test/render-with-i18n";
import { rangeName } from "../../../../test/schedule-blocks";
import { ScheduleEditor } from "./schedule-editor";

const MONDAY = scheduleSlot("s1", 1, "09:00", "13:00");
const addTo = (day: string) =>
  within(screen.getByRole("group", { name: day })).getByRole("button", {
    name: "Agregar franja",
  });
// Times on screen carry non-breaking spaces; the texts compared here are written with plain ones.
const spaced = (text: string | null) => (text ?? "").replace(/\s+/g, " ");
const block = (range: RegExp) => screen.findByRole("button", { name: range });
// The field commits what is typed when it loses focus, as a person tabbing out of it.
const setTime = (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

async function renderEditor(props: Partial<React.ComponentProps<typeof ScheduleEditor>> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const view = await renderWithI18n(<ScheduleEditor slots={[MONDAY]} onSave={onSave} {...props} />);
  // The grid is a lazy chunk: the first query has to wait for it.
  await screen.findByRole("group", { name: "Lunes" });
  return { onSave, ...view };
}

describe("ScheduleEditor: una semana en bloques", () => {
  it("en lectura muestra los días, las franjas como bloques y qué días están cerrados", async () => {
    await renderEditor({
      slots: [MONDAY, scheduleSlot("s2", 0, "10:00", "12:00")],
      onSave: undefined,
    });

    expect(await screen.findByRole("group", { name: "Lunes" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Domingo" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: rangeName("09:00", "13:00") })).toBeTruthy();
    expect(screen.getByRole("button", { name: rangeName("10:00", "12:00") })).toBeTruthy();
    // The day header sums each day up next to its name; a closed day says so and its row is a "Cerrado" band.
    expect(
      within(screen.getByRole("group", { name: "Lunes" })).getByText("4 h · 1 franja"),
    ).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Martes" })).getByText("Cerrado")).toBeTruthy();
    expect(document.querySelectorAll('[data-slot="schedule-closed"]')).toHaveLength(5);
    expect(screen.queryByRole("button", { name: "Editar horario" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Agregar franja" })).toBeNull();
    expect(screen.getByText("Solo lectura").getAttribute("data-slot")).toBe("badge");
    expect(screen.getByText("2 días · 6 h por semana")).toBeTruthy();
  });

  it("el resumen de la semana sigue a lo que se edita, con horas fraccionarias", async () => {
    const { user } = await renderEditor({ slots: [scheduleSlot("s1", 1, "09:00", "13:30")] });
    expect(screen.getByText("1 día · 4.5 h por semana")).toBeTruthy();

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(addTo("Martes"));

    expect(screen.getByText("2 días · 8.5 h por semana")).toBeTruthy();
  });

  it("«Editar horario» pasa a edición y «Descartar» vuelve al horario guardado", async () => {
    const { user } = await renderEditor();

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(addTo("Martes"));
    expect(await screen.findByRole("button", { name: "Guardar horario" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Descartar" }));

    expect(screen.queryByRole("button", { name: "Guardar horario" })).toBeNull();
    expect(await screen.findByRole("button", { name: "Editar horario" })).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: rangeName("09:00", "13:00") })).toHaveLength(1);
  });

  it("agrega una franja a un día cerrado y envía el horario completo ordenado", async () => {
    const { user, onSave } = await renderEditor();

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(addTo("Martes"));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(onSave).toHaveBeenCalledWith({
      slots: [
        { weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00" },
        { weekday: 2, starts_at_local: "09:00", ends_at_local: "13:00" },
      ],
    });
  });

  it("al guardar bien, la vista vuelve a lectura con lo que el servidor confirmó", async () => {
    const { user } = await renderEditor();

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(addTo("Martes"));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(await screen.findByRole("button", { name: "Editar horario" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar horario" })).toBeNull();
  });

  it("si el guardado falla, la edición sigue abierta y conserva lo editado", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("422"));
    const { user } = await renderEditor({ onSave });

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(addTo("Martes"));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(onSave).toHaveBeenCalledOnce();
    expect(await screen.findByRole("button", { name: "Guardar horario" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: rangeName("09:00", "13:00") })).toHaveLength(2);
  });

  it("AC3: el popover del bloque cambia el fin sin arrastrar", async () => {
    const { user, onSave } = await renderEditor();

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    fireEvent.click(await block(rangeName("09:00", "13:00")));
    const popover = await screen.findByRole("dialog", { name: "Editar franja" });
    setTime(within(popover).getByLabelText("Hasta"), "14:00");
    await user.click(within(popover).getByRole("button", { name: "Listo" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(onSave).toHaveBeenCalledWith({
      slots: [{ weekday: 1, starts_at_local: "09:00", ends_at_local: "14:00" }],
    });
  });

  it("guardar con el popover abierto guarda lo que tiene el popover, sin pulsar «Listo»", async () => {
    const { user, onSave } = await renderEditor();

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    fireEvent.click(await block(rangeName("09:00", "13:00")));
    const popover = await screen.findByRole("dialog", { name: "Editar franja" });
    setTime(within(popover).getByLabelText("Hasta"), "14:00");
    // Radix starts listening for outside clicks on the next tick, as in a browser.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(onSave).toHaveBeenCalledWith({
      slots: [{ weekday: 1, starts_at_local: "09:00", ends_at_local: "14:00" }],
    });
  });

  it("con un rango inválido en el popover, un clic fuera no lo cierra ni guarda la semana anterior", async () => {
    const { user, onSave } = await renderEditor();

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    fireEvent.click(await block(rangeName("09:00", "13:00")));
    const popover = await screen.findByRole("dialog", { name: "Editar franja" });
    setTime(within(popover).getByLabelText("Hasta"), "08:00");
    await new Promise((resolve) => setTimeout(resolve, 0));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Editar franja" })).toBeTruthy();
  });

  it("AC3: «Quitar franja» en el popover borra el bloque", async () => {
    const { user, onSave } = await renderEditor({
      slots: [MONDAY, scheduleSlot("s2", 1, "14:00", "18:00")],
    });

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    fireEvent.click(await block(rangeName("09:00", "13:00")));
    const popover = await screen.findByRole("dialog", { name: "Editar franja" });
    await user.click(within(popover).getByRole("button", { name: "Quitar franja" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(onSave).toHaveBeenCalledWith({
      slots: [{ weekday: 1, starts_at_local: "14:00", ends_at_local: "18:00" }],
    });
  });

  it("AC3: un fin anterior al inicio se marca en el popover y no deja guardar", async () => {
    const { user, onSave } = await renderEditor();

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    fireEvent.click(await block(rangeName("09:00", "13:00")));
    const popover = await screen.findByRole("dialog", { name: "Editar franja" });
    setTime(within(popover).getByLabelText("Hasta"), "08:00");

    expect((await within(popover).findByRole("alert")).textContent).toContain(
      "La hora de fin debe ser posterior a la de inicio.",
    );
    expect(within(popover).getByRole("button", { name: "Listo" })).toHaveProperty("disabled", true);
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(onSave).not.toHaveBeenCalled();
  });

  it("«Copiar día a…» reemplaza las franjas de los días elegidos", async () => {
    const { user, onSave } = await renderEditor({
      slots: [MONDAY, scheduleSlot("s2", 2, "15:00", "18:00")],
    });

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(
      within(screen.getByRole("group", { name: "Lunes" })).getByRole("button", {
        name: "Copiar lunes a otros días",
      }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Copiar lunes a otros días" });
    await user.click(within(dialog).getByRole("checkbox", { name: "Martes" }));
    await user.click(within(dialog).getByRole("button", { name: "Copiar" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(onSave).toHaveBeenCalledWith({
      slots: [
        { weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00" },
        { weekday: 2, starts_at_local: "09:00", ends_at_local: "13:00" },
      ],
    });
  });

  it("AC2: dos franjas solapadas marcan el día y NO llaman a guardar", async () => {
    const { user, onSave } = await renderEditor({
      slots: [MONDAY, scheduleSlot("s2", 1, "12:00", "15:00")],
    });

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(onSave).not.toHaveBeenCalled();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Lunes: Esta franja se cruza con otra del mismo día.",
    );
    // The blocks themselves say they are wrong, not only their color.
    for (const name of [rangeName("09:00", "13:00"), rangeName("12:00", "15:00")]) {
      expect((await block(name)).getAttribute("aria-invalid")).toBe("true");
    }
  });

  it("corregir el solape limpia el error y deja guardar", async () => {
    const { user, onSave } = await renderEditor({
      slots: [MONDAY, scheduleSlot("s2", 1, "12:00", "15:00")],
    });

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));
    fireEvent.click(await screen.findByRole("button", { name: rangeName("12:00", "15:00") }));
    const popover = await screen.findByRole("dialog", { name: "Editar franja" });
    setTime(within(popover).getByLabelText("Desde"), "13:00");
    await user.click(within(popover).getByRole("button", { name: "Listo" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));

    expect(screen.queryByRole("alert")).toBeNull();
    expect((await block(rangeName("13:00", "15:00"))).getAttribute("aria-invalid")).toBeNull();
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("muestra cada error que devolvió el servidor en un solo aviso", async () => {
    await renderEditor({
      serverMessages: ["se cruza con otro horario del profesional", "fuera del horario"],
    });

    const alert = await screen.findByRole("alert");
    expect([...alert.querySelectorAll("p")].map((line) => line.textContent)).toEqual([
      "No se pudo guardar el horario: se cruza con otro horario del profesional",
      "No se pudo guardar el horario: fuera del horario",
    ]);
  });

  it("guardar sin franjas pide confirmar que la sucursal quedará cerrada", async () => {
    const { user, onSave } = await renderEditor({ slots: [] });

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));
    expect(onSave).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/la sucursal quedará cerrada/i)).toBeTruthy();

    await user.click(within(dialog).getByRole("button", { name: "Dejar cerrada" }));
    expect(onSave).toHaveBeenCalledWith({ slots: [] });
  });

  it("cancelar la confirmación no guarda", async () => {
    const { user, onSave } = await renderEditor({ slots: [] });

    await user.click(await screen.findByRole("button", { name: "Editar horario" }));
    await user.click(screen.getByRole("button", { name: "Guardar horario" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }),
    );

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  describe("dentro de un modal (formId)", () => {
    async function renderInDialog(
      props: Partial<React.ComponentProps<typeof ScheduleEditor>> = {},
    ) {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const view = await renderWithI18n(
        <>
          <ScheduleEditor slots={[MONDAY]} onSave={onSave} formId="schedule" {...props} />
          <button type="submit" form="schedule">
            Pie del modal
          </button>
        </>,
      );
      await screen.findByRole("group", { name: "Lunes" });
      return { onSave, ...view };
    }

    it("no pinta su propio botón ni su modo lectura: el pie del modal envía el horario", async () => {
      const { user, onSave } = await renderInDialog();

      expect(screen.queryByRole("button", { name: "Guardar horario" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Editar horario" })).toBeNull();
      await user.click(addTo("Martes"));
      await user.click(screen.getByRole("button", { name: "Pie del modal" }));

      expect(onSave).toHaveBeenCalledWith({
        slots: [
          { weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00" },
          { weekday: 2, starts_at_local: "09:00", ends_at_local: "13:00" },
        ],
      });
    });

    it("un rango cambiado en el popover, aún sin «Listo», ya cuenta como cambio sin guardar", async () => {
      const onDirtyChange = vi.fn();
      await renderInDialog({ onDirtyChange });

      fireEvent.click(await block(rangeName("09:00", "13:00")));
      const popover = await screen.findByRole("dialog", { name: "Editar franja" });
      setTime(within(popover).getByLabelText("Hasta"), "14:00");

      expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    });

    it("avisa cuando el horario difiere del guardado y cuando vuelve a coincidir", async () => {
      const onDirtyChange = vi.fn();
      const { user } = await renderInDialog({ onDirtyChange });

      await user.click(addTo("Martes"));
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);

      // Both days now hold the same hours: the second block is Tuesday's, the one the click added.
      const blocks = await screen.findAllByRole("button", { name: rangeName("09:00", "13:00") });
      fireEvent.click(blocks[1]!);
      const popover = await screen.findByRole("dialog", { name: "Editar franja" });
      await user.click(within(popover).getByRole("button", { name: "Quitar franja" }));
      expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    });
  });

  describe("fiel al diseño", () => {
    const WEEK = [
      scheduleSlot("m1", 1, "08:00", "12:00"),
      scheduleSlot("m2", 1, "13:00", "18:00"),
      scheduleSlot("t1", 2, "09:00", "13:00"),
      scheduleSlot("s1", 6, "08:00", "13:00"),
    ];
    const edit = async (user: Awaited<ReturnType<typeof renderEditor>>["user"]) =>
      user.click(await screen.findByRole("button", { name: "Editar horario" }));

    it("el eje va de «6 a. m.» a «8 p. m.» sin minutos y los bloques dicen su franja corta y su duración", async () => {
      await renderEditor({ slots: WEEK, onSave: undefined });

      const axis = screen.getByTestId("schedule-axis");
      expect(
        [...axis.querySelectorAll("[data-hour]")].map((tick) => spaced(tick.textContent)),
      ).toEqual([
        "6 a. m.",
        "7 a. m.",
        "8 a. m.",
        "9 a. m.",
        "10 a. m.",
        "11 a. m.",
        "12 p. m.",
        "1 p. m.",
        "2 p. m.",
        "3 p. m.",
        "4 p. m.",
        "5 p. m.",
        "6 p. m.",
        "7 p. m.",
        "8 p. m.",
      ]);
      expect(
        within(screen.getByRole("group", { name: "Lunes" })).getByText("9 h · 2 franjas"),
      ).toBeTruthy();
      const first = await block(rangeName("08:00", "12:00"));
      expect(first.getAttribute("aria-label")).toMatch(/^Lunes, /);
      expect(within(first).getByText("8:00 – 12:00 p. m.")).toBeTruthy();
      expect(within(first).getByText("4 h")).toBeTruthy();
      // The library's own day title over the axis is gone: the only day names are the rows'.
      expect(screen.queryByText(/^lunes/)).toBeNull();
      const legend = screen.getByRole("list", { name: "Leyenda" });
      expect(
        within(legend)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["Abierto", "Cerrado"]);
    });

    it("una franja a las 5:00 a. m. ensancha el eje para que se vea", async () => {
      await renderEditor({ slots: [scheduleSlot("e", 1, "05:00", "09:00")], onSave: undefined });

      const ticks = [...screen.getByTestId("schedule-axis").querySelectorAll("[data-hour]")];
      expect(spaced(ticks[0]!.textContent)).toBe("5 a. m.");
      expect(spaced(ticks.at(-1)!.textContent)).toBe("8 p. m.");
    });

    it("AC8: en edición cada día tiene interruptor y copiar, los bloques asas, y el pie avisa de cambios solo tras el primero", async () => {
      const { user } = await renderEditor({ slots: WEEK });
      expect(screen.queryByRole("switch")).toBeNull();

      await edit(user);

      for (const day of [
        "lunes",
        "martes",
        "miércoles",
        "jueves",
        "viernes",
        "sábado",
        "domingo",
      ]) {
        expect(screen.getByRole("switch", { name: `Abierto el ${day}` })).toBeTruthy();
        expect(screen.getByRole("button", { name: `Copiar ${day} a otros días` })).toBeTruthy();
      }
      expect(
        screen.getByRole("switch", { name: "Abierto el lunes" }).getAttribute("aria-checked"),
      ).toBe("true");
      expect(
        screen.getByRole("switch", { name: "Abierto el domingo" }).getAttribute("aria-checked"),
      ).toBe("false");
      const first = await block(rangeName("08:00", "12:00"));
      expect(first.querySelectorAll('[data-slot="schedule-handle"]')).toHaveLength(2);
      expect(
        screen.getByText(
          "Arrastre en un día vacío para crear una franja; arrastre los bordes para ajustarla.",
        ),
      ).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Editar horario" })).toBeNull();
      expect(screen.getByRole("button", { name: "Copiar lunes a lunes–viernes" })).toBeTruthy();
      expect(
        within(screen.getByRole("list", { name: "Leyenda" })).getByText(
          "Franja nueva al arrastrar",
        ),
      ).toBeTruthy();
      expect(screen.getByRole("button", { name: "Descartar" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Guardar horario" })).toBeTruthy();
      expect(screen.queryByText("Cambios sin guardar")).toBeNull();

      await user.click(screen.getByRole("switch", { name: "Abierto el domingo" }));

      expect(screen.getByText("Cambios sin guardar")).toBeTruthy();
      expect(
        screen.getByRole("switch", { name: "Abierto el domingo" }).getAttribute("aria-checked"),
      ).toBe("true");
      expect(await block(rangeName("09:00", "17:00"))).toBeTruthy();
    });

    it("decisión 4: apagar y volver a encender un día restaura sus franjas de antes", async () => {
      const { user, onSave } = await renderEditor({ slots: WEEK });
      await edit(user);

      await user.click(screen.getByRole("switch", { name: "Abierto el sábado" }));
      expect(
        within(screen.getByRole("group", { name: "Sábado" })).getByText("Cerrado"),
      ).toBeTruthy();
      await user.click(screen.getByRole("switch", { name: "Abierto el sábado" }));
      await user.click(screen.getByRole("button", { name: "Guardar horario" }));

      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          slots: expect.arrayContaining([
            { weekday: 6, starts_at_local: "08:00", ends_at_local: "13:00" },
          ]),
        }),
      );
    });

    it("AC10: el popover no tiene título; Desde, Hasta, «Quitar franja» y «Listo»", async () => {
      const { user } = await renderEditor({ slots: WEEK });
      await edit(user);

      fireEvent.click(await block(rangeName("08:00", "12:00")));
      const popover = await screen.findByRole("dialog", { name: "Editar franja" });

      expect(within(popover).queryByText("Editar franja")).toBeNull();
      expect(within(popover).getByLabelText("Desde")).toBeTruthy();
      expect(within(popover).getByLabelText("Hasta")).toBeTruthy();
      expect(within(popover).getByRole("button", { name: "Quitar franja" })).toBeTruthy();
      expect(within(popover).getByRole("button", { name: "Listo" })).toBeTruthy();
    });
  });
});
