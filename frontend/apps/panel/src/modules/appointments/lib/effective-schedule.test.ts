import type { components } from "@ceiba/api-client";
import { describe, expect, it } from "vitest";
import type { AgendaBlock } from "./agenda-model";
import {
  branchBounds,
  clipDay,
  closedReasons,
  effectiveRanges,
  effectiveWeek,
  outsideRanges,
  openForProfessional,
  openForResource,
  refusalReason,
  slotsOn,
} from "./effective-schedule";
import { wallClockToInstant } from "./agenda-time";

type Slot = components["schemas"]["WeeklyScheduleSlot"];

const MANAGUA = "America/Managua";
const MONDAY = 1;
const TUESDAY = 2;
const SATURDAY = 6;

const slot = (weekday: number, starts: string, ends: string): Slot =>
  ({
    id: `${weekday}-${starts}-${ends}`,
    weekday,
    starts_at_local: starts,
    ends_at_local: ends,
  }) as Slot;

// Sucursal Centro, Monday to Friday.
const branchWeek = [1, 2, 3, 4, 5].flatMap((weekday) => [
  slot(weekday, "09:00", "13:00"),
  slot(weekday, "14:00", "18:00"),
]);

// Don Efraín: declared hours that reach outside the branch's.
const efrainWeek = [1, 2, 3, 4, 5].flatMap((weekday) => [
  slot(weekday, "08:00", "12:00"),
  slot(weekday, "13:00", "17:00"),
]);
efrainWeek.push(slot(SATURDAY, "08:00", "12:00"));

// Ramiro: Tuesday to Saturday, exactly the branch's hours.
const ramiroWeek = [2, 3, 4, 5, 6].flatMap((weekday) => [
  slot(weekday, "09:00", "13:00"),
  slot(weekday, "14:00", "18:00"),
]);

const branchDay = (weekday: number) => slotsOn(branchWeek, weekday);

describe("franjas abiertas (la misma regla del motor de disponibilidad)", () => {
  it("un profesional abre en la intersección de la sucursal y su horario", () => {
    expect(openForProfessional(branchWeek, [slot(3, "07:00", "12:00")], 3)).toEqual([[540, 720]]);
  });

  it("un profesional sin franjas propias queda cerrado", () => {
    expect(openForProfessional(branchWeek, [], 3)).toEqual([]);
  });

  it("sin horario de sucursal disponible (rol profesional) usa solo el propio", () => {
    expect(openForProfessional(null, [slot(3, "07:00", "12:00")], 3)).toEqual([[420, 720]]);
  });

  it("un recurso sin franjas hereda la sucursal y con franjas intersecta", () => {
    expect(openForResource(branchWeek, [], 3)).toEqual([
      [540, 780],
      [840, 1080],
    ]);
    expect(openForResource(branchWeek, [slot(3, "17:00", "20:00")], 3)).toEqual([[1020, 1080]]);
  });
});

describe("horario efectivo del escenario", () => {
  it("el lunes de Don Efraín queda dentro de la sucursal, con su apertura y su cierre", () => {
    expect(effectiveRanges(MONDAY, branchWeek, efrainWeek, "professional")).toEqual([
      [540, 720],
      [840, 1020],
    ]);
    expect(branchBounds(branchWeek, MONDAY)).toEqual({ opens: 540, closes: 1080 });
  });

  it("el martes de Ramiro no tiene nada fuera y el recurso sin franjas sigue la sucursal", () => {
    expect(effectiveRanges(TUESDAY, branchWeek, ramiroWeek, "professional")).toEqual([
      [540, 780],
      [840, 1080],
    ]);
    expect(outsideRanges(branchDay(TUESDAY), [540, 780])).toEqual([]);
    expect(outsideRanges(branchDay(TUESDAY), [840, 1080])).toEqual([]);
    expect(effectiveRanges(MONDAY, branchWeek, [], "resource")).toEqual([
      [540, 780],
      [840, 1080],
    ]);
  });

  it("el sábado la sucursal cierra: no hay apertura, el día queda cerrado y el efectivo vacío", () => {
    expect(branchBounds(branchWeek, SATURDAY)).toBeNull();
    expect(outsideRanges(branchDay(SATURDAY), [480, 720])).toEqual([
      { kind: "branchClosed", start: 480, end: 720 },
    ]);
    expect(effectiveRanges(SATURDAY, branchWeek, efrainWeek, "professional")).toEqual([]);
  });

  it("la semana efectiva trae solo las franjas que quedan abiertas, en orden de lunes a domingo", () => {
    expect(effectiveWeek(branchWeek, efrainWeek, "professional")).toEqual([
      { weekday: 1, start: "09:00", end: "12:00" },
      { weekday: 1, start: "14:00", end: "17:00" },
      { weekday: 2, start: "09:00", end: "12:00" },
      { weekday: 2, start: "14:00", end: "17:00" },
      { weekday: 3, start: "09:00", end: "12:00" },
      { weekday: 3, start: "14:00", end: "17:00" },
      { weekday: 4, start: "09:00", end: "12:00" },
      { weekday: 4, start: "14:00", end: "17:00" },
      { weekday: 5, start: "09:00", end: "12:00" },
      { weekday: 5, start: "14:00", end: "17:00" },
    ]);
  });
});

describe("tramos fuera de la sucursal", () => {
  it("antes de abrir, el cierre del almuerzo y después de cerrar", () => {
    expect(outsideRanges(branchDay(MONDAY), [480, 720])).toEqual([
      { kind: "beforeOpen", start: 480, end: 540 },
    ]);
    expect(outsideRanges(branchDay(MONDAY), [780, 1020])).toEqual([
      { kind: "gap", start: 780, end: 840 },
    ]);
    expect(outsideRanges(branchDay(MONDAY), [900, 1140])).toEqual([
      { kind: "afterClose", start: 1080, end: 1140 },
    ]);
  });

  it("una franja por tramo abierto, pegada a la apertura y al cierre, no deja ningún tramo", () => {
    expect(outsideRanges(branchDay(MONDAY), [540, 720])).toEqual([]);
    expect(outsideRanges(branchDay(MONDAY), [840, 1020])).toEqual([]);
  });

  it("una franja de longitud cero no es efectiva", () => {
    expect(openForProfessional(branchWeek, [slot(1, "09:00", "09:00")], 1)).toEqual([]);
  });
});

describe("clipDay", () => {
  const drafts = [
    { weekday: MONDAY, start: "08:00", end: "12:00" },
    { weekday: MONDAY, start: "12:00", end: "15:00" },
  ];

  it("recorta cada franja y parte la que cruza el almuerzo", () => {
    expect(clipDay(drafts, MONDAY, branchWeek)).toEqual([
      { weekday: MONDAY, start: "09:00", end: "12:00" },
      { weekday: MONDAY, start: "12:00", end: "13:00" },
      { weekday: MONDAY, start: "14:00", end: "15:00" },
    ]);
  });

  it("un día cerrado no deja franjas", () => {
    expect(
      clipDay([{ weekday: SATURDAY, start: "08:00", end: "12:00" }], SATURDAY, branchWeek),
    ).toEqual([]);
  });
});

describe("closedReasons", () => {
  it("parte el hueco donde cambia el motivo: el almuerzo de la sucursal o el dueño", () => {
    expect(closedReasons([720, 840], branchDay(MONDAY))).toEqual([
      { start: 720, end: 780, reason: "owner" },
      { start: 780, end: 840, reason: "branch" },
    ]);
  });

  it("sin horario de sucursal conocido todo es del dueño", () => {
    expect(closedReasons([720, 840], null)).toEqual([{ start: 720, end: 840, reason: "owner" }]);
  });
});

const DAY = "2026-11-18";
const at = (clock: string) => {
  const instant = wallClockToInstant(`${DAY}T${clock}:00`, MANAGUA);
  if (!instant) throw new Error("invalid wall clock");
  return instant;
};

const closed: AgendaBlock = {
  resourceId: "p1",
  start: `${DAY}T12:00:00`,
  end: `${DAY}T13:00:00`,
  kind: "closed",
  reason: "branch",
};
const absence: AgendaBlock = {
  resourceId: "p2",
  start: `${DAY}T15:00:00`,
  end: `${DAY}T16:00:00`,
  kind: "absence",
  reason: null,
  span: "between",
};

describe("refusalReason", () => {
  it("una banda cerrada o una ausencia no se puede agendar; un hueco sí", () => {
    expect(
      refusalReason(
        [closed, absence],
        { resourceId: "p1", startsAt: at("12:30") },
        { now: null, timeZone: MANAGUA },
      ),
    ).toBe("closed");
    expect(
      refusalReason(
        [closed, absence],
        { resourceId: "p2", startsAt: at("15:30") },
        { now: null, timeZone: MANAGUA },
      ),
    ).toBe("closed");
    expect(
      refusalReason(
        [closed, absence],
        { resourceId: "p1", startsAt: at("13:30") },
        { now: null, timeZone: MANAGUA },
      ),
    ).toBeNull();
  });

  it("la banda de otra columna no bloquea; la vista Semana mira todas", () => {
    expect(
      refusalReason(
        [closed],
        { resourceId: "p2", startsAt: at("12:30") },
        { now: null, timeZone: MANAGUA },
      ),
    ).toBeNull();
    expect(
      refusalReason(
        [closed],
        { resourceId: null, startsAt: at("12:30") },
        { now: null, timeZone: MANAGUA },
      ),
    ).toBe("closed");
  });

  it("el pasado se mide en el reloj de la sucursal, con el instante exacto permitido", () => {
    const now = `${DAY}T14:00:00`;
    expect(
      refusalReason([], { resourceId: "p1", startsAt: at("13:59") }, { now, timeZone: MANAGUA }),
    ).toBe("past");
    expect(
      refusalReason([], { resourceId: "p1", startsAt: at("14:00") }, { now, timeZone: MANAGUA }),
    ).toBeNull();
    expect(
      refusalReason(
        [],
        { resourceId: "p1", startsAt: at("09:00") },
        { now: null, timeZone: MANAGUA },
      ),
    ).toBeNull();
  });
});
