import { formatClock } from "@ceiba/i18n";
import { Toaster } from "@ceiba/ui";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { scheduleSlot } from "../../../../test/fixtures";
import type { BranchWeek } from "../../api/catalog";
import { renderWithI18n } from "../../../../test/render-with-i18n";
import { ScheduleListEditor } from "./schedule-list-editor";

const MONDAY = scheduleSlot("s1", 1, "09:00", "13:00");
const WEEK = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

const day = (name: string) => screen.getByRole("group", { name });
// Times on screen carry non-breaking spaces; the texts compared here are written with plain ones.
const spaced = (text: string | null) => (text ?? "").replace(/\s+/g, " ");
// The field commits what is typed when it loses focus, as a person tabbing out of it.
const setTime = (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const times = (name: string) =>
  within(day(name))
    .queryAllByRole("combobox")
    .map((field) => (field as HTMLInputElement).value);

/** Opens a time field's list (as the arrow key does) and reads its options. */
const optionsOf = (field: HTMLElement) => {
  fireEvent.keyDown(field, { key: "ArrowDown" });
  return screen.getAllByRole("option").map((option) => spaced(option.textContent));
};

async function renderList(props: Partial<React.ComponentProps<typeof ScheduleListEditor>> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const view = await renderWithI18n(
    <>
      <ScheduleListEditor
        slots={[MONDAY]}
        onSave={onSave}
        formId="schedule"
        branchName="Sucursal Centro"
        timeZone="America/Managua"
        {...props}
      />
      <button type="submit" form="schedule">
        Pie del modal
      </button>
      <Toaster />
    </>,
  );
  return { onSave, ...view };
}

describe("ScheduleListEditor: la semana como lista de días", () => {
  it("siete días en orden con interruptor, franjas en pastillas y «No atiende» en el día apagado (AC12)", async () => {
    await renderList();

    expect(
      screen.getByRole("heading", { name: "Horario semanal en Sucursal Centro" }),
    ).toBeTruthy();
    expect(screen.getByText("Hora de Managua")).toBeTruthy();
    expect(screen.getAllByRole("group").map((group) => group.getAttribute("aria-label"))).toEqual(
      WEEK,
    );

    const monday = day("Lunes");
    expect(
      within(monday).getByRole("switch", { name: "Atiende el lunes" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(within(monday).getByRole("combobox", { name: "Lunes: desde" })).toHaveProperty(
      "value",
      formatClock("09:00"),
    );
    expect(within(monday).getByRole("combobox", { name: "Lunes: hasta" })).toHaveProperty(
      "value",
      formatClock("13:00"),
    );
    expect(within(monday).getAllByRole("button", { name: "Quitar franja" })).toHaveLength(1);
    expect(within(monday).getByRole("button", { name: "Agregar franja" })).toBeTruthy();

    const sunday = day("Domingo");
    expect(
      within(sunday)
        .getByRole("switch", { name: "Atiende el domingo" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(within(sunday).getByText("No atiende")).toBeTruthy();
    expect(within(sunday).queryByRole("combobox")).toBeNull();
    expect(within(sunday).queryByRole("button", { name: "Agregar franja" })).toBeNull();

    // A list, not the hour grid.
    expect(document.querySelector("[data-slot=schedule-timeline]")).toBeNull();
  });

  it("agregar suma una franja tras la última; quitar todas deja el día en «No atiende»", async () => {
    const { user } = await renderList();

    await user.click(within(day("Lunes")).getByRole("button", { name: "Agregar franja" }));
    expect(times("Lunes")).toEqual([
      formatClock("09:00"),
      formatClock("13:00"),
      formatClock("13:00"),
      formatClock("17:00"),
    ]);

    await user.click(within(day("Lunes")).getAllByRole("button", { name: "Quitar franja" })[0]!);
    await user.click(within(day("Lunes")).getByRole("button", { name: "Quitar franja" }));

    expect(within(day("Lunes")).getByText("No atiende")).toBeTruthy();
    expect(
      within(day("Lunes"))
        .getByRole("switch", { name: "Atiende el lunes" })
        .getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("apagar un día lo deja sin franjas; encenderlo restaura las que tenía o crea una de 9 a 5", async () => {
    const { user } = await renderList();

    await user.click(within(day("Lunes")).getByRole("switch", { name: "Atiende el lunes" }));
    expect(within(day("Lunes")).getByText("No atiende")).toBeTruthy();
    expect(times("Lunes")).toEqual([]);

    await user.click(within(day("Lunes")).getByRole("switch", { name: "Atiende el lunes" }));
    expect(times("Lunes")).toEqual([formatClock("09:00"), formatClock("13:00")]);

    await user.click(within(day("Martes")).getByRole("switch", { name: "Atiende el martes" }));
    expect(times("Martes")).toEqual([formatClock("09:00"), formatClock("17:00")]);
  });

  it("dos franjas que se cruzan marcan el error en ese día y no se envía (AC14)", async () => {
    const { user, onSave } = await renderList();

    await user.click(within(day("Lunes")).getByRole("button", { name: "Agregar franja" }));
    const starts = within(day("Lunes")).getAllByRole("combobox", { name: "Lunes: desde" });
    setTime(starts[1]!, "12:00");
    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    expect(onSave).not.toHaveBeenCalled();
    const alert = within(day("Lunes")).getByRole("alert");
    expect(spaced(alert.textContent)).toBe(
      "Las franjas 9:00 – 1:00 p. m. y 12:00 – 5:00 p. m. se cruzan.",
    );
    expect(starts[1]!.getAttribute("aria-invalid")).toBe("true");
    expect(within(day("Martes")).queryByRole("alert")).toBeNull();
  });

  it("una franja que termina antes de empezar lo dice con sus horas y bloquea el guardado", async () => {
    const { user, onSave } = await renderList();

    setTime(within(day("Lunes")).getByRole("combobox", { name: "Lunes: hasta" }), "08:00");
    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(spaced(within(day("Lunes")).getByRole("alert").textContent)).toBe(
      "La franja 9:00 – 8:00 a. m. termina antes de empezar.",
    );
  });

  it("guardar envía la semana completa con el mismo PUT que los bloques", async () => {
    const { user, onSave } = await renderList();

    await user.click(within(day("Martes")).getByRole("switch", { name: "Atiende el martes" }));
    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave).toHaveBeenCalledWith({
      slots: [
        { weekday: 1, starts_at_local: "09:00", ends_at_local: "13:00" },
        { weekday: 2, starts_at_local: "09:00", ends_at_local: "17:00" },
      ],
    });
  });

  describe("guardar una semana sin franjas", () => {
    const emptyTheWeek = async (user: Awaited<ReturnType<typeof renderList>>["user"]) => {
      await user.click(within(day("Lunes")).getByRole("switch", { name: "Atiende el lunes" }));
      await user.click(screen.getByRole("button", { name: "Pie del modal" }));
      return screen.findByRole("alertdialog", { name: "¿Dejar sin horario?" });
    };

    it("pide confirmar; cancelar no guarda", async () => {
      const { user, onSave } = await renderList();

      const confirm = await emptyTheWeek(user);
      expect(
        within(confirm).getByText("No se le podrán agendar citas hasta que tenga franjas."),
      ).toBeTruthy();
      await user.click(within(confirm).getByRole("button", { name: "Cancelar" }));

      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(onSave).not.toHaveBeenCalled();
    });

    it("al confirmar guarda la semana vacía", async () => {
      const { user, onSave } = await renderList();

      const confirm = await emptyTheWeek(user);
      await user.click(within(confirm).getByRole("button", { name: "Dejar sin horario" }));

      await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
      expect(onSave).toHaveBeenCalledWith({ slots: [] });
    });

    it("si ya estaba vacía no pregunta", async () => {
      const { user, onSave } = await renderList({ slots: [] });

      await user.click(screen.getByRole("button", { name: "Pie del modal" }));

      await waitFor(() => expect(onSave).toHaveBeenCalledWith({ slots: [] }));
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
  });

  it("avisa cuando difiere de lo guardado y cuando vuelve a coincidir", async () => {
    const onDirtyChange = vi.fn();
    const { user } = await renderList({ onDirtyChange });

    await user.click(within(day("Martes")).getByRole("switch", { name: "Atiende el martes" }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await user.click(within(day("Martes")).getByRole("switch", { name: "Atiende el martes" }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("sin permiso de editar, la semana se lee sin interruptores, horas editables ni botones", async () => {
    await renderList({ onSave: undefined, formId: undefined });

    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: /franja|sucursal/i })).toBeNull();
    expect(spaced(within(day("Lunes")).getByText(/9:00/).textContent)).toBe(
      "9:00 a. m. – 1:00 p. m.",
    );
    expect(within(day("Domingo")).getByText("No atiende")).toBeTruthy();
  });

  describe("«Usar horario de la sucursal»", () => {
    const branchWeek = [
      scheduleSlot("b1", 3, "08:00", "12:00"),
      scheduleSlot("b2", 3, "13:00", "17:00"),
    ];

    it("con franjas propias pide confirmar; al confirmar reemplaza la semana sin guardar", async () => {
      const onDirtyChange = vi.fn();
      const loadBranchSchedule = vi.fn().mockResolvedValue(branchWeek);
      const { user, onSave } = await renderList({ loadBranchSchedule, onDirtyChange });

      await user.click(screen.getByRole("button", { name: "Usar horario de la sucursal" }));
      const confirm = await screen.findByRole("alertdialog", {
        name: "¿Usar el horario de la sucursal?",
      });
      await user.click(within(confirm).getByRole("button", { name: "Cancelar" }));
      expect(times("Lunes")).toEqual([formatClock("09:00"), formatClock("13:00")]);

      await user.click(screen.getByRole("button", { name: "Usar horario de la sucursal" }));
      await user.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Reemplazar" }),
      );

      await waitFor(() => expect(within(day("Lunes")).getByText("No atiende")).toBeTruthy());
      expect(times("Miércoles")).toEqual([
        formatClock("08:00"),
        formatClock("12:00"),
        formatClock("13:00"),
        formatClock("17:00"),
      ]);
      expect(onSave).not.toHaveBeenCalled();
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    });

    it("sin franjas propias reemplaza al momento, sin preguntar", async () => {
      const loadBranchSchedule = vi.fn().mockResolvedValue(branchWeek);
      const { user } = await renderList({ slots: [], loadBranchSchedule });

      await user.click(screen.getByRole("button", { name: "Usar horario de la sucursal" }));

      await waitFor(() => expect(times("Miércoles")).toHaveLength(4));
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("si se agrega una franja mientras carga el de la sucursal, pide confirmar antes de reemplazar", async () => {
      let resolve: (week: typeof branchWeek) => void = () => {};
      const loadBranchSchedule = vi.fn(
        () => new Promise<typeof branchWeek>((done) => (resolve = done)),
      );
      const { user } = await renderList({ slots: [], loadBranchSchedule });

      await user.click(screen.getByRole("button", { name: "Usar horario de la sucursal" }));
      await user.click(within(day("Martes")).getByRole("switch", { name: "Atiende el martes" }));
      expect(times("Martes")).toHaveLength(2);
      resolve(branchWeek);

      const confirm = await screen.findByRole("alertdialog", {
        name: "¿Usar el horario de la sucursal?",
      });
      await user.click(within(confirm).getByRole("button", { name: "Cancelar" }));
      expect(times("Martes")).toHaveLength(2);
      expect(times("Miércoles")).toEqual([]);
    });

    it("si la sucursal no tiene horario, no cambia nada y lo avisa", async () => {
      const loadBranchSchedule = vi.fn().mockResolvedValue([]);
      const { user } = await renderList({ loadBranchSchedule });

      await user.click(screen.getByRole("button", { name: "Usar horario de la sucursal" }));

      expect(await screen.findByText("La sucursal no tiene horario.")).toBeTruthy();
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(times("Lunes")).toEqual([formatClock("09:00"), formatClock("13:00")]);
    });

    it("no aparece si no se puede leer el horario de la sucursal ni en lectura", async () => {
      await renderList();
      expect(screen.queryByRole("button", { name: "Usar horario de la sucursal" })).toBeNull();
    });
  });
});

describe("ScheduleListEditor: horario efectivo de la sucursal", () => {
  const branchWeek = [1, 2, 3, 4, 5].flatMap((weekday) => [
    scheduleSlot(`b${weekday}m`, weekday, "09:00", "13:00"),
    scheduleSlot(`b${weekday}t`, weekday, "14:00", "18:00"),
  ]);
  const ramiroTuesday = [
    scheduleSlot("rt1", 2, "09:00", "13:00"),
    scheduleSlot("rt2", 2, "14:00", "18:00"),
  ];
  const efrainWeek = [
    scheduleSlot("em1", 1, "08:00", "12:00"),
    scheduleSlot("em2", 1, "13:00", "17:00"),
    scheduleSlot("es1", 6, "08:00", "12:00"),
  ];

  it("limita cada franja al horario de la sucursal y lo escribe bajo el día", async () => {
    await renderList({ slots: ramiroTuesday, branchWeek: { status: "ready", slots: branchWeek } });

    expect(times("Martes")).toEqual([
      formatClock("09:00"),
      formatClock("13:00"),
      formatClock("14:00"),
      formatClock("18:00"),
    ]);
    expect(spaced(within(day("Martes")).getByText(/^Sucursal:/).textContent)).toBe(
      "Sucursal: 9:00 a. m. – 1:00 p. m., 2:00 p. m. – 6:00 p. m.",
    );
    // The branch closes on Sunday: it cannot be switched on.
    const sunday = day("Domingo");
    expect(within(sunday).getByRole("switch", { name: "Atiende el domingo" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(within(sunday).getByText("No atiende")).toBeTruthy();
  });

  it("la lista de horas de inicio va de la apertura al cierre de la sucursal e incluye el almuerzo", async () => {
    await renderList({ slots: ramiroTuesday, branchWeek: { status: "ready", slots: branchWeek } });

    const start = within(day("Martes")).getAllByRole("combobox", { name: "Martes: desde" })[0]!;
    const options = optionsOf(start);

    expect(options[0]).toBe("9:00 a. m.");
    expect(options.at(-1)).toBe("6:00 p. m.");
    expect(options).toEqual(expect.arrayContaining(["1:00 p. m.", "1:30 p. m.", "2:00 p. m."]));
    expect(options).not.toContain("8:45 a. m.");
  });

  it("escribir fuera del horario de la sucursal marca el campo y no guarda", async () => {
    const { user, onSave } = await renderList({
      slots: ramiroTuesday,
      branchWeek: { status: "ready", slots: branchWeek },
    });

    const start = within(day("Martes")).getAllByRole("combobox", { name: "Martes: desde" })[0]!;
    setTime(start, "07:30");
    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(start.getAttribute("aria-invalid")).toBe("true");
    expect(within(day("Martes")).getByRole("alert")).toBeTruthy();
  });

  it("un día con franjas de una sucursal cerrada dice que la sucursal cierra y se puede apagar", async () => {
    const { user } = await renderList({
      slots: efrainWeek,
      branchWeek: { status: "ready", slots: branchWeek },
    });

    const saturday = day("Sábado");
    expect(within(saturday).getByText("La sucursal cierra este día")).toBeTruthy();
    const toggle = within(saturday).getByRole("switch", { name: "Atiende el sábado" });
    expect(toggle).toHaveProperty("disabled", false);

    await user.click(toggle);
    expect(within(day("Sábado")).getByText("No atiende")).toBeTruthy();
    expect(within(day("Sábado")).getByRole("switch", { name: "Atiende el sábado" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("una franja nueva nace dentro del horario de la sucursal", async () => {
    const { user } = await renderList({
      slots: [scheduleSlot("m1", 1, "08:00", "12:00")],
      branchWeek: { status: "ready", slots: branchWeek },
    });

    await user.click(within(day("Lunes")).getByRole("button", { name: "Agregar franja" }));

    expect(times("Lunes")).toEqual([
      formatClock("08:00"),
      formatClock("12:00"),
      formatClock("12:00"),
      formatClock("16:00"),
    ]);
  });

  it("avisa por franja lo que queda fuera, con su descripción accesible", async () => {
    await renderList({ slots: efrainWeek, branchWeek: { status: "ready", slots: branchWeek } });

    const monday = day("Lunes");
    expect(
      spaced(
        within(monday).getByText(/^Fuera del horario de la sucursal \(abre 9:00 a\. m\.\)$/)
          .textContent,
      ),
    ).toBe("Fuera del horario de la sucursal (abre 9:00 a. m.)");
    expect(
      spaced(within(monday).getByText(/cerrada de 1:00 p\. m\. a 2:00 p\. m\./).textContent),
    ).toBe("Fuera del horario de la sucursal (cerrada de 1:00 p. m. a 2:00 p. m.)");
    const start = within(monday).getAllByRole("combobox", { name: "Lunes: desde" })[0]!;
    expect(start.getAttribute("aria-describedby")).toBe(
      within(monday).getByText(/^Fuera del horario de la sucursal \(abre 9:00 a\. m\.\)$/).id,
    );
    // A day the branch closes does not repeat a warning per slot.
    expect(within(day("Sábado")).getByText("La sucursal cierra este día")).toBeTruthy();
    expect(within(day("Sábado")).queryByText(/^Fuera del horario/)).toBeNull();
  });

  it("guardar con horas fuera no envía y pide ajustar el día", async () => {
    const { user, onSave } = await renderList({
      slots: efrainWeek,
      branchWeek: { status: "ready", slots: branchWeek },
    });

    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(
      within(day("Lunes")).getByText("Ajuste las franjas al horario de la sucursal para guardar."),
    ).toBeTruthy();
    expect(
      within(day("Lunes")).getByRole("button", {
        name: "Ajustar el lunes al horario de la sucursal",
      }),
    ).toBeTruthy();
  });

  it("«Ajustar» recorta el día, quita los avisos y «Deshacer» lo devuelve", async () => {
    const onDirtyChange = vi.fn();
    const { user, onSave } = await renderList({
      slots: efrainWeek,
      branchWeek: { status: "ready", slots: branchWeek },
      onDirtyChange,
    });

    await user.click(
      within(day("Lunes")).getByRole("button", {
        name: "Ajustar el lunes al horario de la sucursal",
      }),
    );

    expect(times("Lunes")).toEqual([
      formatClock("09:00"),
      formatClock("12:00"),
      formatClock("14:00"),
      formatClock("17:00"),
    ]);
    expect(
      within(day("Lunes")).queryByText(/^Fuera del horario de la sucursal \(abre 9:00 a\. m\.\)$/),
    ).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    // The other days stay as they were: Saturday still has its slot and its warning.
    expect(times("Sábado")).toEqual([formatClock("08:00"), formatClock("12:00")]);
    expect(within(day("Sábado")).getByText("La sucursal cierra este día")).toBeTruthy();
    expect(within(day("Lunes")).queryAllByRole("combobox", { name: /Lunes/ })).not.toHaveLength(0);
    for (const field of within(day("Lunes")).getAllByRole("combobox")) {
      expect(field.getAttribute("aria-invalid")).not.toBe("true");
    }

    await user.click(within(day("Lunes")).getByRole("button", { name: "Deshacer el lunes" }));
    expect(times("Lunes")).toEqual([
      formatClock("08:00"),
      formatClock("12:00"),
      formatClock("13:00"),
      formatClock("17:00"),
    ]);
    expect(
      within(day("Lunes")).getByText(/^Fuera del horario de la sucursal \(abre 9:00 a\. m\.\)$/),
    ).toBeTruthy();
    expect(
      within(day("Lunes"))
        .getAllByRole("combobox", { name: "Lunes: desde" })[0]!
        .getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("«Ajustar» un día sin nada dentro de la sucursal lo deja apagado y «Deshacer» lo devuelve", async () => {
    const { user } = await renderList({
      slots: efrainWeek,
      branchWeek: { status: "ready", slots: branchWeek },
    });

    await user.click(
      within(day("Sábado")).getByRole("button", {
        name: "Ajustar el sábado al horario de la sucursal",
      }),
    );

    expect(within(day("Sábado")).getByText("No atiende")).toBeTruthy();
    expect(within(day("Sábado")).getByRole("switch", { name: "Atiende el sábado" })).toHaveProperty(
      "disabled",
      true,
    );

    // The day is off, but the adjustment can still be undone without discarding the whole edit.
    await user.click(within(day("Sábado")).getByRole("button", { name: "Deshacer el sábado" }));

    expect(times("Sábado")).toEqual([formatClock("08:00"), formatClock("12:00")]);
    expect(within(day("Sábado")).getByText("La sucursal cierra este día")).toBeTruthy();
    expect(
      within(day("Sábado")).getByRole("switch", { name: "Atiende el sábado" }),
    ).not.toHaveProperty("disabled", true);
  });

  it("con todo ajustado guarda solo lo que cae dentro y sin el sábado", async () => {
    const { user, onSave } = await renderList({
      slots: efrainWeek,
      branchWeek: { status: "ready", slots: branchWeek },
    });

    await user.click(
      within(day("Lunes")).getByRole("button", {
        name: "Ajustar el lunes al horario de la sucursal",
      }),
    );
    await user.click(
      within(day("Sábado")).getByRole("button", {
        name: "Ajustar el sábado al horario de la sucursal",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave).toHaveBeenCalledWith({
      slots: [
        { weekday: 1, starts_at_local: "09:00", ends_at_local: "12:00" },
        { weekday: 1, starts_at_local: "14:00", ends_at_local: "17:00" },
      ],
    });
  });

  it("una franja que solo cruza el almuerzo avisa pero guarda", async () => {
    const { user, onSave } = await renderList({
      slots: [scheduleSlot("m1", 1, "12:00", "15:00")],
      branchWeek: { status: "ready", slots: branchWeek },
    });

    expect(
      within(day("Lunes")).getByText(
        /^Fuera del horario de la sucursal \(cerrada de 1:00 p\. m\. a 2:00 p\. m\.\)$/,
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        slots: [{ weekday: 1, starts_at_local: "12:00", ends_at_local: "15:00" }],
      }),
    );
  });

  /** The branch's week on its way: a button of the test brings it, as the request answering. */
  async function renderWaiting(slots: ReturnType<typeof scheduleSlot>[]) {
    const onSave = vi.fn().mockResolvedValue(undefined);
    function Waiting() {
      const [week, setWeek] = useState<BranchWeek>({ status: "loading" });
      return (
        <>
          <ScheduleListEditor
            slots={slots}
            onSave={onSave}
            formId="schedule"
            branchName="Sucursal Centro"
            timeZone="America/Managua"
            branchWeek={week}
          />
          <button type="submit" form="schedule">
            Pie del modal
          </button>
          <button type="button" onClick={() => setWeek({ status: "ready", slots: branchWeek })}>
            Llega la sucursal
          </button>
        </>
      );
    }
    const view = await renderWithI18n(<Waiting />);
    return { onSave, ...view };
  }

  it("mientras llega el horario de la sucursal no guarda y lo dice; al llegar aplica sus límites", async () => {
    const { user, onSave } = await renderWaiting(efrainWeek);

    await user.click(screen.getByRole("button", { name: "Pie del modal" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(
      "Esperando el horario de la sucursal para guardar.",
    );

    await user.click(screen.getByRole("button", { name: "Llega la sucursal" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(
      within(day("Lunes")).getByText("Ajuste las franjas al horario de la sucursal para guardar."),
    ).toBeTruthy();
    expect(screen.queryByText("Esperando el horario de la sucursal para guardar.")).toBeNull();
  });

  it("si lo que esperaba cabe en la sucursal, al llegar el horario guarda sin otro clic", async () => {
    const { user, onSave } = await renderWaiting(ramiroTuesday);

    await user.click(screen.getByRole("button", { name: "Pie del modal" }));
    expect(onSave).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Llega la sucursal" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  });

  it("si se edita mientras espera, al llegar el horario no guarda lo que no se pidió guardar", async () => {
    const { user, onSave } = await renderWaiting(ramiroTuesday);

    await user.click(screen.getByRole("button", { name: "Pie del modal" }));
    await user.click(within(day("Martes")).getAllByRole("button", { name: "Quitar franja" })[1]!);
    await user.click(screen.getByRole("button", { name: "Llega la sucursal" }));

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByText("Esperando el horario de la sucursal para guardar.")).toBeNull();
  });

  it("con la sucursal ilegible lo dice, no limita las horas y deja guardar", async () => {
    const { user, onSave } = await renderList({
      slots: [scheduleSlot("m1", 1, "07:30", "12:00")],
      branchWeek: { status: "unreadable" },
    });

    expect(
      screen.getByText("No se pudo leer el horario de la sucursal; las horas no se limitan."),
    ).toBeTruthy();
    expect(
      within(day("Lunes")).queryByText(/^Fuera del horario de la sucursal \(abre 9:00 a\. m\.\)$/),
    ).toBeNull();

    const options = optionsOf(
      within(day("Lunes")).getAllByRole("combobox", { name: "Lunes: desde" })[0]!,
    );
    expect(options[0]).toBe("12:00 a. m.");
    expect(options.at(-1)).toBe("11:45 p. m.");
    fireEvent.keyDown(within(day("Lunes")).getAllByRole("combobox")[0]!, { key: "Escape" });

    await user.click(within(day("Lunes")).getByRole("button", { name: "Agregar franja" }));
    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  });

  it("un recurso sin franjas propias lo dice y, al vaciar, confirma que seguirá el horario de la sucursal", async () => {
    const { user, onSave } = await renderList({
      slots: [scheduleSlot("r1", 1, "09:00", "13:00")],
      branchWeek: { status: "ready", slots: branchWeek },
      ownerKind: "resource",
    });

    await user.click(within(day("Lunes")).getByRole("button", { name: "Quitar franja" }));
    expect(screen.getByText("Sin horario propio: sigue el horario de la sucursal.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Pie del modal" }));

    const confirm = await screen.findByRole("alertdialog", { name: "¿Dejar sin horario?" });
    expect(within(confirm).getByText("Seguirá el horario de la sucursal.")).toBeTruthy();
    await user.click(within(confirm).getByRole("button", { name: "Dejar sin horario" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ slots: [] }));
  });

  it("un recurso con franjas de lunes a sábado tiene los mismos límites, avisos y bloqueo que un profesional", async () => {
    const { user, onSave } = await renderList({
      slots: [1, 2, 3, 4, 5, 6].map((weekday) =>
        scheduleSlot(`r${weekday}`, weekday, "08:00", "17:00"),
      ),
      branchWeek: { status: "ready", slots: branchWeek },
      ownerKind: "resource",
    });

    const monday = day("Lunes");
    expect(
      within(monday).getByText(
        /^Fuera del horario de la sucursal \(abre 9:00 a\. m\.; cerrada de 1:00 p\. m\. a 2:00 p\. m\.\)$/,
      ),
    ).toBeTruthy();
    expect(within(day("Sábado")).getByText("La sucursal cierra este día")).toBeTruthy();
    expect(
      optionsOf(within(monday).getAllByRole("combobox", { name: "Lunes: desde" })[0]!)[0],
    ).toBe("9:00 a. m.");

    await user.click(screen.getByRole("button", { name: "Pie del modal" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(
      within(day("Sábado")).getByText("Ajuste las franjas al horario de la sucursal para guardar."),
    ).toBeTruthy();
  });
});

describe("ScheduleListEditor en el celular (compact)", () => {
  const slotButton = (name: RegExp) => screen.getByRole("button", { name });
  const sheet = () => screen.getByRole("dialog", { name: "Franja del lunes" });

  it("cada franja es un botón con su rango, sin campos de hora en la fila", async () => {
    await renderList({ compact: true });

    expect(within(day("Lunes")).queryAllByRole("combobox")).toHaveLength(0);
    const pill = slotButton(/^Editar la franja del lunes/);
    expect(spaced(pill.textContent)).toBe(
      `${spaced(formatClock("09:00"))} – ${spaced(formatClock("13:00"))}`,
    );
    expect(within(day("Lunes")).getByText(/9:00 a\. m\./)).toBeTruthy();
    expect(within(day("Martes")).getByText("No atiende")).toBeTruthy();
  });

  it("tocar la franja abre la hoja «Franja del lunes»; «Listo» aplica la nueva hora", async () => {
    const onDirtyChange = vi.fn();
    const { user } = await renderList({ compact: true, onDirtyChange });

    await user.click(slotButton(/^Editar la franja del lunes/));
    const panel = sheet();
    setTime(within(panel).getByRole("combobox", { name: "Hasta" }), formatClock("15:00"));
    await user.click(within(panel).getByRole("button", { name: "Listo" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Franja del lunes" })).toBeNull(),
    );
    expect(spaced(slotButton(/^Editar la franja del lunes/).textContent)).toBe(
      `${spaced(formatClock("09:00"))} – ${spaced(formatClock("15:00"))}`,
    );
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it("un rango al revés no deja cerrar con «Listo» y lo dice", async () => {
    const { user } = await renderList({ compact: true });

    await user.click(slotButton(/^Editar la franja del lunes/));
    setTime(within(sheet()).getByRole("combobox", { name: "Hasta" }), formatClock("08:00"));

    expect(within(sheet()).getByRole("alert").textContent).not.toBe("");
    expect(within(sheet()).getByRole("button", { name: "Listo" })).toHaveProperty("disabled", true);
  });

  it("«Quitar franja» la elimina y el día queda sin franjas", async () => {
    const { user } = await renderList({ compact: true });

    await user.click(slotButton(/^Editar la franja del lunes/));
    await user.click(within(sheet()).getByRole("button", { name: "Quitar franja" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Franja del lunes" })).toBeNull(),
    );
    expect(screen.queryByRole("button", { name: /^Editar la franja del lunes/ })).toBeNull();
  });

  it("guardar con la hoja abierta envía la hora que tiene la hoja", async () => {
    const { user, onSave } = await renderList({ compact: true });

    await user.click(slotButton(/^Editar la franja del lunes/));
    setTime(within(sheet()).getByRole("combobox", { name: "Hasta" }), formatClock("16:00"));
    fireEvent.submit(document.getElementById("schedule")!);

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      slots: [{ weekday: 1, starts_at_local: "09:00", ends_at_local: "16:00" }],
    });
  });

  it("«+ Franja» agrega una franja al día", async () => {
    const { user } = await renderList({ compact: true });

    await user.click(within(day("Lunes")).getByRole("button", { name: "Agregar franja" }));

    expect(
      within(day("Lunes")).getAllByRole("button", { name: /^Editar la franja del lunes/ }),
    ).toHaveLength(2);
  });
});
