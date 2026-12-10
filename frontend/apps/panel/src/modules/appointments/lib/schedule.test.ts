import { ApiError } from "@ceiba/api-client";
import { describe, expect, it } from "vitest";
import {
  addSlotTo,
  branchDayView,
  copyDay,
  isUsableSlot,
  moveSlot,
  reopenedDay,
  scheduleErrorsByDay,
  resizeEnd,
  resizeStart,
  sameWeek,
  slotProblem,
  summarizeWeek,
  toDrafts,
  toPayload,
  validateSlots,
  weekTotals,
  windowOf,
  type SlotDraft,
} from "./schedule";
import { WEEK_ORDER } from "./agenda-time";

const draft = (key: string, weekday: number, start: string, end: string): SlotDraft => ({
  key,
  weekday,
  start,
  end,
});

describe("validateSlots", () => {
  it("no marca franjas válidas ni franjas contiguas (fin = inicio de la siguiente)", () => {
    const problems = validateSlots([
      draft("a", 1, "09:00", "13:00"),
      draft("b", 1, "13:00", "17:00"),
      draft("c", 2, "09:00", "13:00"),
    ]);
    expect(problems.size).toBe(0);
  });

  it("marca solape el mismo día en las dos franjas", () => {
    const problems = validateSlots([
      draft("a", 1, "09:00", "13:00"),
      draft("b", 1, "12:00", "15:00"),
    ]);
    expect(problems.get("a")).toBe("overlap");
    expect(problems.get("b")).toBe("overlap");
  });

  it("el mismo horario en otro día NO es solape (adversarial: no comparar entre días)", () => {
    expect(
      validateSlots([draft("a", 1, "09:00", "13:00"), draft("b", 2, "09:00", "13:00")]).size,
    ).toBe(0);
  });

  it("marca fin igual o anterior al inicio", () => {
    const problems = validateSlots([
      draft("a", 1, "13:00", "13:00"),
      draft("b", 2, "15:00", "09:00"),
    ]);
    expect(problems.get("a")).toBe("endBeforeStart");
    expect(problems.get("b")).toBe("endBeforeStart");
  });

  it("marca la hora vacía como requerida y no la usa para detectar solapes", () => {
    const problems = validateSlots([draft("a", 1, "", "13:00"), draft("b", 1, "09:00", "12:00")]);
    expect(problems.get("a")).toBe("required");
    expect(problems.has("b")).toBe(false);
  });

  it("un solape de tres franjas marca solo las que se cruzan", () => {
    const problems = validateSlots([
      draft("a", 3, "08:00", "10:00"),
      draft("b", 3, "09:00", "11:00"),
      draft("c", 3, "14:00", "16:00"),
    ]);
    expect([...problems.keys()].sort()).toEqual(["a", "b"]);
  });
});

describe("conversión con el contrato", () => {
  it("WEEK_ORDER muestra lunes primero y domingo (0) al final", () => {
    expect(WEEK_ORDER).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it("toDrafts y toPayload son inversas y el payload sale ordenado por día y hora", () => {
    const drafts = toDrafts([
      { id: "x", weekday: 0, starts_at_local: "10:00", ends_at_local: "12:00" },
      { id: "y", weekday: 1, starts_at_local: "14:00", ends_at_local: "18:00" },
      { id: "z", weekday: 1, starts_at_local: "08:00", ends_at_local: "12:00" },
    ]);
    expect(toPayload(drafts)).toEqual({
      slots: [
        { weekday: 0, starts_at_local: "10:00", ends_at_local: "12:00" },
        { weekday: 1, starts_at_local: "08:00", ends_at_local: "12:00" },
        { weekday: 1, starts_at_local: "14:00", ends_at_local: "18:00" },
      ],
    });
  });
});

describe("franja usable", () => {
  it("slotProblem distingue hora faltante, fin no posterior y franja bien formada", () => {
    expect(slotProblem({ start: "", end: "13:00" })).toBe("required");
    expect(slotProblem({ start: "9:00", end: "13:00" })).toBe("required");
    expect(slotProblem({ start: "13:00", end: "13:00" })).toBe("endBeforeStart");
    expect(slotProblem({ start: "09:00", end: "13:00" })).toBeNull();
    expect(isUsableSlot({ start: "09:00", end: "13:00" })).toBe(true);
    expect(isUsableSlot({ start: "15:00", end: "09:00" })).toBe(false);
  });
});

describe("acciones sobre la semana", () => {
  const monday = draft("a", 1, "09:00", "13:00");

  it("addSlotTo pone la franja nueva a continuación de la última del día, o a las 9:00 en un día cerrado", () => {
    expect(addSlotTo([monday], 1, "n")).toContainEqual(draft("n", 1, "13:00", "17:00"));
    expect(addSlotTo([monday], 2, "n")).toContainEqual(draft("n", 2, "09:00", "13:00"));
  });

  it("addSlotTo no agrega nada si después de la última franja no caben 15 minutos", () => {
    for (const end of ["23:59", "23:50", "23:45"]) {
      const night = [draft("a", 1, "20:00", end)];
      expect(addSlotTo(night, 1, "n"), end).toEqual(night);
    }
  });

  it("addSlotTo con algo de sitio antes de medianoche deja una semana que se puede guardar", () => {
    const week = addSlotTo([draft("a", 1, "18:00", "23:40")], 1, "n");

    expect(week).toContainEqual(draft("n", 1, "23:40", "23:59"));
    expect(validateSlots(week).size).toBe(0);
  });

  it("addSlotTo nunca pasa del final del día", () => {
    const late = draft("a", 1, "18:00", "22:00");
    expect(addSlotTo([late], 1, "n")).toContainEqual(draft("n", 1, "22:00", "23:59"));
  });

  it("moveSlot conserva la duración al mover a otro día y hora", () => {
    expect(moveSlot([monday], "a", 3, "10:30")).toEqual([draft("a", 3, "10:30", "14:30")]);
  });

  it("moveSlot con inicio a las 23:45 nunca produce 24:00: la franja queda dentro del día", () => {
    const [moved] = moveSlot([monday], "a", 1, "23:45");

    expect(moved!.end).toBe("23:59");
    expect(moved!.end > moved!.start).toBe(true);
    expect(validateSlots([moved!]).size).toBe(0);
  });

  it("resizeEnd respeta un mínimo de 15 minutos y el final del día", () => {
    expect(resizeEnd([monday], "a", "09:05")).toEqual([draft("a", 1, "09:00", "09:15")]);
    expect(resizeEnd([monday], "a", "23:59")).toEqual([draft("a", 1, "09:00", "23:59")]);
  });

  it("resizeStart mueve solo el inicio, sin pasar del fin menos 15 minutos", () => {
    expect(resizeStart([monday], "a", "08:00")).toEqual([draft("a", 1, "08:00", "13:00")]);
    expect(resizeStart([monday], "a", "12:55")).toEqual([draft("a", 1, "12:45", "13:00")]);
  });

  it("copyDay deja en los días elegidos exactamente las franjas del día origen, con claves nuevas", () => {
    let next = 0;
    const result = copyDay(
      [monday, draft("b", 1, "14:00", "18:00"), draft("c", 2, "15:00", "18:00")],
      1,
      [2, 3],
      () => `k${++next}`,
    );

    expect(
      result.filter((slot) => slot.weekday === 2).map(({ start, end }) => [start, end]),
    ).toEqual([
      ["09:00", "13:00"],
      ["14:00", "18:00"],
    ]);
    expect(result.filter((slot) => slot.weekday === 3)).toHaveLength(2);
    expect(new Set(result.map((slot) => slot.key)).size).toBe(result.length);
  });
});

describe("windowOf", () => {
  it("muestra de 6 a. m. a 9 p. m. si nada cae fuera", () => {
    expect(windowOf([draft("a", 1, "09:00", "13:00")])).toEqual({
      startMinute: 6 * 60,
      endMinute: 21 * 60,
    });
  });

  it("se amplía a la hora completa que contiene un bloque fuera de la ventana", () => {
    expect(windowOf([draft("a", 1, "05:15", "21:30")])).toEqual({
      startMinute: 5 * 60,
      endMinute: 22 * 60,
    });
    expect(windowOf([draft("a", 1, "20:00", "23:59")]).endMinute).toBe(24 * 60);
  });

  it("ignora las franjas que todavía no son usables", () => {
    expect(windowOf([draft("a", 1, "02:00", "")])).toEqual({
      startMinute: 6 * 60,
      endMinute: 21 * 60,
    });
  });
});

describe("weekTotals", () => {
  it("cuenta los días abiertos y los minutos de la semana", () => {
    expect(
      weekTotals([
        draft("a", 1, "08:00", "12:00"),
        draft("b", 1, "13:00", "18:00"),
        draft("c", 6, "08:00", "13:30"),
        draft("d", 2, "", "13:00"),
      ]),
    ).toEqual({ days: 2, minutes: 9 * 60 + 5 * 60 + 30 });
  });
});

describe("summarizeWeek", () => {
  const weekdays = [1, 2, 3, 4, 5].flatMap((day) => [
    draft(`m${day}`, day, "08:00", "12:00"),
    draft(`t${day}`, day, "13:00", "18:00"),
  ]);

  it("agrupa los días consecutivos con las mismas franjas, en orden lunes a domingo", () => {
    expect(summarizeWeek([draft("s", 6, "08:00", "13:00"), ...weekdays])).toEqual([
      {
        days: [1, 2, 3, 4, 5],
        ranges: [
          ["08:00", "12:00"],
          ["13:00", "18:00"],
        ],
      },
      { days: [6], ranges: [["08:00", "13:00"]] },
      { days: [0], ranges: [] },
    ]);
  });

  it("ordena las franjas de cada día por su inicio, sin importar el orden de llegada", () => {
    const summary = summarizeWeek([
      draft("b", 1, "13:00", "18:00"),
      draft("a", 1, "08:00", "12:00"),
      draft("c", 2, "08:00", "12:00"),
      draft("d", 2, "13:00", "18:00"),
    ]);
    expect(summary[0]).toEqual({
      days: [1, 2],
      ranges: [
        ["08:00", "12:00"],
        ["13:00", "18:00"],
      ],
    });
  });

  it("no junta días iguales que no son consecutivos", () => {
    const summary = summarizeWeek([
      draft("l", 1, "09:00", "17:00"),
      draft("m", 2, "09:00", "17:00"),
      draft("x", 3, "10:00", "14:00"),
      draft("j", 4, "09:00", "17:00"),
    ]);
    expect(summary.map((row) => row.days)).toEqual([[1, 2], [3], [4], [5, 6, 0]]);
    expect(summary[3]!.ranges).toEqual([]);
  });

  it("el domingo con franjas y el sábado cerrado quedan cada uno en su fila", () => {
    expect(summarizeWeek([...weekdays, draft("d", 0, "09:00", "13:00")]).slice(1)).toEqual([
      { days: [6], ranges: [] },
      { days: [0], ranges: [["09:00", "13:00"]] },
    ]);
  });

  it("una semana sin franjas no tiene filas", () => {
    expect(summarizeWeek([])).toEqual([]);
  });
});

describe("sameWeek", () => {
  it("compara las franjas sin importar el orden ni las claves de la interfaz", () => {
    const week = [draft("a", 1, "09:00", "13:00"), draft("b", 2, "14:00", "18:00")];

    expect(sameWeek(week, [draft("x", 2, "14:00", "18:00"), draft("y", 1, "09:00", "13:00")])).toBe(
      true,
    );
    expect(sameWeek(week, [draft("a", 1, "09:00", "13:00")])).toBe(false);
    expect(sameWeek(week, [draft("a", 1, "09:00", "13:00"), draft("b", 2, "14:00", "18:15")])).toBe(
      false,
    );
    expect(sameWeek([], [])).toBe(true);
  });
});

describe("horas fuera del horario de la sucursal", () => {
  const branch = (...slots: Array<[number, string, string]>) =>
    slots.map(([weekday, start, end]) => ({ weekday, start, end }));

  it("clasifica antes de abrir y el cierre intermedio; solo lo de antes de abrir bloquea", () => {
    const view = branchDayView(
      branch([1, "09:00", "13:00"], [1, "14:00", "18:00"]),
      [draft("a", 1, "08:00", "12:00"), draft("b", 1, "13:00", "17:00")],
      1,
    );

    expect(view.status).toBe("open");
    expect(view.hours).toEqual([
      [9 * 60, 13 * 60],
      [14 * 60, 18 * 60],
    ]);
    expect(view.bounds).toEqual({ opens: 9 * 60, closes: 18 * 60 });
    expect(view.outsideBySlot.get("a")).toEqual([
      { kind: "beforeOpen", start: 8 * 60, end: 9 * 60 },
    ]);
    expect(view.outsideBySlot.get("b")).toEqual([{ kind: "gap", start: 13 * 60, end: 14 * 60 }]);
    expect(view.blocking).toBe(true);
  });

  it("un día que la sucursal cierra bloquea con su propio motivo", () => {
    const view = branchDayView(branch([1, "09:00", "13:00"]), [draft("s", 6, "08:00", "12:00")], 6);

    expect(view.status).toBe("closed");
    expect(view.bounds).toBeNull();
    expect(view.outsideBySlot.get("s")).toEqual([
      { kind: "branchClosed", start: 8 * 60, end: 12 * 60 },
    ]);
    expect(view.blocking).toBe(true);
  });

  it("una franja dentro de la sucursal no deja tramos ni bloqueos; solo cuenta su día", () => {
    const view = branchDayView(
      branch([1, "09:00", "13:00"], [1, "14:00", "18:00"]),
      [draft("m", 1, "09:00", "12:00"), draft("t", 2, "07:00", "08:00")],
      1,
    );

    expect(view.outsideBySlot.size).toBe(0);
    expect(view.blocking).toBe(false);
  });

  it("una franja que solo cruza el almuerzo avisa sin bloquear; una a medio escribir no cuenta", () => {
    const view = branchDayView(
      branch([1, "09:00", "13:00"], [1, "14:00", "18:00"]),
      [draft("l", 1, "12:00", "15:00"), draft("h", 1, "", "08:00")],
      1,
    );

    expect([...view.outsideBySlot.keys()]).toEqual(["l"]);
    expect(view.blocking).toBe(false);
  });

  it("sin el horario de la sucursal no hay límites, avisos ni bloqueo", () => {
    expect(branchDayView(null, [draft("a", 1, "05:00", "23:00")], 1)).toEqual({
      status: "unknown",
      hours: [],
      bounds: null,
      outsideBySlot: new Map(),
      blocking: false,
    });
  });
});

describe("franjas nuevas con el horario de la sucursal", () => {
  it("addSlotTo nace y termina dentro de los límites del día", () => {
    expect(addSlotTo([], 1, "k", { opens: 9 * 60, closes: 13 * 60 })).toEqual([
      { key: "k", weekday: 1, start: "09:00", end: "13:00" },
    ]);
  });

  it("addSlotTo no añade nada si no queda hueco antes del cierre", () => {
    expect(
      addSlotTo([draft("a", 1, "12:00", "13:00")], 1, "k", { opens: 9 * 60, closes: 13 * 60 }),
    ).toEqual([draft("a", 1, "12:00", "13:00")]);
  });

  it("reopenedDay recorta lo restaurado a los límites y usa la apertura si no queda nada", () => {
    expect(
      reopenedDay([draft("a", 1, "08:00", "12:00")], 1, () => "k", {
        opens: 10 * 60,
        closes: 11 * 60,
      }),
    ).toEqual([{ key: "k", weekday: 1, start: "10:00", end: "11:00" }]);
    expect(reopenedDay([], 6, () => "k", { opens: 9 * 60, closes: 10 * 60 })).toEqual([
      { key: "k", weekday: 6, start: "09:00", end: "10:00" },
    ]);
  });
});

describe("scheduleErrorsByDay", () => {
  const payload = {
    slots: [
      { weekday: 1, starts_at_local: "09:00", ends_at_local: "12:00" },
      { weekday: 6, starts_at_local: "08:00", ends_at_local: "12:00" },
    ],
  };
  const general = () => ["genérico"];
  const outside = (field: string) =>
    new ApiError(422, "appointments.schedule_outside_branch_hours", "No cabe", [
      { field, code: "outside_branch_hours", message: `fuera ${field}` },
    ]);

  it("lleva el error de una franja al día de esa franja en el cuerpo enviado", () => {
    const result = scheduleErrorsByDay(outside("slots[1]"), payload, general);

    expect([...result.byDay]).toEqual([[6, ["fuera slots[1]"]]]);
    expect(result.general).toEqual([]);
  });

  it("deja general un error sin franja (slots: overlap) y uno con un índice que no se envió", () => {
    expect(scheduleErrorsByDay(outside("slots"), payload, general).general).toEqual(["genérico"]);
    expect(scheduleErrorsByDay(outside("slots[7]"), payload, general).byDay.size).toBe(0);
  });

  it("un fallo que no es 422 no se reparte por días", () => {
    const result = scheduleErrorsByDay(
      new ApiError(500, "internal.error", "Error"),
      payload,
      general,
    );

    expect(result).toEqual({ byDay: new Map(), general: ["genérico"] });
  });
});
